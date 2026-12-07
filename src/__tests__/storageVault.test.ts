import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MemoryLocalStorage,
  buildTestParametres,
} from './testHelpers.ts';
import {
  CloudRestStorageAdapter,
  DEFAULT_CLOUD_ROOT_FOLDER,
  ONEDRIVE_LARGE_UPLOAD_THRESHOLD_BYTES,
  ONEDRIVE_OAUTH_AUTHORIZE_URL,
  ONEDRIVE_OAUTH_SCOPE,
  ONEDRIVE_OAUTH_TOKEN_URL,
  ONEDRIVE_TOKEN_ENC_PREFIX,
  ONEDRIVE_UPLOAD_CHUNK_SIZE_BYTES,
  OneDriveSessionManager,
  STORAGE_SCHEMA_VERSION,
  StandaloneIdbStore,
  StorageEngine,
  StorageEngineError,
  VAULT_KEY_FILENAME,
  buildOneDriveOAuthUrlParams,
  createOneDrivePkcePair,
  createOneDrivePkcePairSync,
  deriveIsolatedOneDriveProfileIdForAccount,
  exchangeOneDriveAuthCodeForTokens,
  fetchOneDriveAccountIdentity,
  refreshOneDriveAccessToken,
  resetSilentOneDriveRefreshCooldown,
  setCloudTransientRetryDelaysForTests,
  setSilentOneDriveRefreshOverrideForTests,
  sha256Hex,
  type StorageVaultConfig,
} from '../storageEngine';
import { StorageModeController } from '../storageModeController';
import { storageEngine as sharedStorageEngine } from '../standaloneCore';
import OfflineDB from '../offlineStorage';


test('Étape 1 & 3 — CredentialVault supports none, quick, AES-GCM PIN lock/unlock, wrong PIN rejection, and resetVault()', async () => {
  const memLs = new MemoryLocalStorage();
  const prevLs = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: Storage }).localStorage = memLs;

  try {
    const engine1 = new StorageEngine();
    const sampleCfg: StorageVaultConfig = {
      mode: 'php',
      php: {
        bridgeUrl: 'https://exemple.fr/agendas/storage_bridge.php',
        bearerToken: 'token-ultra-secret-1234',
      },
      googleSheetsClientId: '987654321-abc.apps.googleusercontent.com',
    };

    // 1. Mode PIN haute sécurité (PBKDF2 + AES-GCM)
    await engine1.vault.saveConfig(sampleCfg, 'pin', '2468');
    const serializedLs = Array.from({ length: memLs.length }, (_, i) => memLs.getItem(memLs.key(i)!) || '').join('\n');
    assert.ok(!serializedLs.includes('token-ultra-secret-1234'), 'Bearer token must never be stored in plaintext');

    // Simulation d'un rechargement de page : le coffre est verrouillé tant que le PIN n'est pas saisi
    const reloadedEngine = new StorageEngine();
    assert.equal(reloadedEngine.vault.getStateSummary().locked, true);
    assert.equal(reloadedEngine.vault.getStateSummary().persistenceMode, 'pin');

    await assert.rejects(
      async () => reloadedEngine.vault.unlockConfig('0000'),
      /incorrect|déchiffrement|PIN/i,
      'Wrong PIN must fail AES-GCM authentication'
    );

    const unlocked = await reloadedEngine.vault.unlockConfig('2468');
    assert.equal(unlocked?.php?.bearerToken, 'token-ultra-secret-1234');
    assert.equal(unlocked?.googleSheetsClientId, '987654321-abc.apps.googleusercontent.com');
    assert.equal(reloadedEngine.vault.getStateSummary().locked, false);

    // 2. Mode ouverture rapide ('quick')
    await reloadedEngine.vault.saveConfig(sampleCfg, 'quick');
    const quickEngine = new StorageEngine();
    const autoLoaded = await quickEngine.vault.unlockConfig();
    assert.equal(autoLoaded?.php?.bridgeUrl, 'https://exemple.fr/agendas/storage_bridge.php');

    // 3. resetVault() (« Code PIN oublié / Réinitialiser »)
    await quickEngine.vault.resetVault();
    assert.equal(quickEngine.vault.getStateSummary().hasStoredVault, false);
    assert.equal(quickEngine.vault.getUnlockedConfig(), null);
  } finally {
    if (prevLs === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = prevLs;
    }
  }
});

test('Modification 03 : 3 modes de mémorisation (none, quick, pin), verrouillage manuel et auto-lock d’inactivité', async () => {
  const prevLs = (globalThis as { localStorage?: Storage }).localStorage;
  const prevSs = (globalThis as { sessionStorage?: Storage }).sessionStorage;
  const memLs = new MemoryLocalStorage();
  const memSs = new MemoryLocalStorage();
  (globalThis as { localStorage?: Storage }).localStorage = memLs;
  (globalThis as { sessionStorage?: Storage }).sessionStorage = memSs;

  try {
    // 1. Mode 1 (none) : sessionStorage uniquement, rien dans localStorage
    const engine1 = new StorageEngine();
    const sessionCfg: StorageVaultConfig = {
      mode: 'php',
      googleSheetsClientId: '111-session.apps.googleusercontent.com',
      php: {
        bridgeUrl: 'https://exemple.fr/storage_bridge.php',
        bearerToken: 'jeton-session-volatile',
      },
    };
    await engine1.vault.saveConfig(sessionCfg, 'none');
    assert.equal(engine1.vault.getStateSummary().persistenceMode, 'none');
    assert.equal(engine1.vault.getStateSummary().hasStoredVault, false);
    assert.equal(engine1.vault.getStateSummary().locked, false);
    assert.equal(memLs.getItem('mes_agendas_v1711_vault_envelope'), null);
    assert.ok(memSs.getItem('mes_agendas_v1711_session_vault') !== null);

    // Survit au rechargement d'onglet tant que sessionStorage est actif :
    const engine1Reloaded = new StorageEngine();
    assert.equal(engine1Reloaded.vault.getStateSummary().persistenceMode, 'none');
    assert.equal(engine1Reloaded.vault.getUnlockedConfig()?.php?.bearerToken, 'jeton-session-volatile');
    engine1.dispose();
    engine1Reloaded.dispose();

    // Disparaît dès la fermeture de l'onglet (sessionStorage vidé) :
    memSs.clear();
    const engine1AfterTabClose = new StorageEngine();
    assert.equal(engine1AfterTabClose.vault.getUnlockedConfig(), null);
    engine1AfterTabClose.dispose();

    // 2. Mode 2 (quick) : localStorage sans PIN, non verrouillé au démarrage, reconnexion transparente
    const engine2 = new StorageEngine();
    const quickCfg: StorageVaultConfig = {
      mode: 'browser',
      googleSheetsClientId: '222-quick.apps.googleusercontent.com',
      webdav: {
        baseUrl: 'https://cloud.exemple.fr/remote.php/dav/files/alice/Agendas',
        authType: 'basic',
        username: 'alice',
        password: 'secret-app-password',
      },
    };
    await engine2.vault.saveConfig(quickCfg, 'quick');
    assert.equal(engine2.vault.getStateSummary().persistenceMode, 'quick');
    assert.equal(engine2.vault.getStateSummary().hasStoredVault, true);
    assert.equal(engine2.vault.getStateSummary().locked, false);
    engine2.dispose();

    // Simulation d'un redémarrage complet du navigateur (sessionStorage vide, nouvelle instance) :
    memSs.clear();
    const engine2Boot = new StorageEngine();
    assert.equal(engine2Boot.vault.getStateSummary().persistenceMode, 'quick');
    assert.equal(engine2Boot.vault.getStateSummary().locked, false, 'Mode quick ne doit jamais afficher le coffre verrouillé');
    const autoUnlocked = await engine2Boot.unlockAndActivateSavedVault();
    assert.equal(autoUnlocked?.googleSheetsClientId, '222-quick.apps.googleusercontent.com');
    assert.equal(autoUnlocked?.webdav?.password, 'secret-app-password');
    engine2Boot.dispose();

    // 3. Mode 3 (pin) : PBKDF2 + AES-GCM, verrouillage manuel et verrouillage auto sur inactivité
    const lockEvents: Array<{ reason: 'manual' | 'inactivity'; lockedAt: string }> = [];
    const engine3 = new StorageEngine({ inactivityTimeoutMs: 70 });
    engine3.onVaultLocked((payload) => {
      lockEvents.push(payload);
    });
    const pinCfg: StorageVaultConfig = {
      mode: 'browser',
      googleSheetsClientId: '333-pin.apps.googleusercontent.com',
      php: {
        bridgeUrl: 'https://secure.exemple.fr/storage_bridge.php',
        bearerToken: 'secret-aes-gcm-pin',
      },
    };
    await engine3.configureAdapter(pinCfg, { mode: 'pin', masterPin: '2468' });
    assert.equal(engine3.isPinSessionUnlocked(), true);
    assert.equal(engine3.vault.getStateSummary().locked, false);

    // Une activité utilisateur remet le compteur d'inactivité à zéro :
    await new Promise((r) => setTimeout(r, 40));
    engine3.recordUserActivity(true);
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(engine3.isPinSessionUnlocked(), true, 'Activité intermédiaire doit repousser le verrouillage auto');

    // Après expiration du délai d'inactivité, le coffre se verrouille tout seul :
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(engine3.isPinSessionUnlocked(), false);
    assert.equal(engine3.vault.getStateSummary().locked, true);
    assert.equal(engine3.vault.getUnlockedConfig(), null);
    assert.equal(lockEvents.some((ev) => ev.reason === 'inactivity'), true);

    // Redéverrouillage avec le PIN maître, puis verrouillage manuel immédiat :
    await engine3.unlockAndActivateSavedVault('2468');
    assert.equal(engine3.isPinSessionUnlocked(), true);
    const manualLocked = await engine3.lockVault('manual');
    assert.equal(manualLocked, true);
    assert.equal(engine3.isPinSessionUnlocked(), false);
    assert.equal(engine3.vault.getStateSummary().locked, true);
    assert.equal(lockEvents[lockEvents.length - 1]?.reason, 'manual');
    engine3.dispose();
  } finally {
    if (prevLs === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = prevLs;
    }
    if (prevSs === undefined) {
      delete (globalThis as { sessionStorage?: Storage }).sessionStorage;
    } else {
      (globalThis as { sessionStorage?: Storage }).sessionStorage = prevSs;
    }
  }
});

test('Modification 03 : exportVaultFile() et importVaultFile() portables (.key.json) entre appareils en Mode 2 et Mode 3', async () => {
  const prevLs = (globalThis as { localStorage?: Storage }).localStorage;
  const prevSs = (globalThis as { sessionStorage?: Storage }).sessionStorage;
  const memLs = new MemoryLocalStorage();
  const memSs = new MemoryLocalStorage();
  (globalThis as { localStorage?: Storage }).localStorage = memLs;
  (globalThis as { sessionStorage?: Storage }).sessionStorage = memSs;

  try {
    // A. Mode 1 (none) refuse l'export avec un code d'erreur explicite :
    const engineNone = new StorageEngine();
    await engineNone.vault.saveConfig({ mode: 'browser' }, 'none');
    await assert.rejects(
      () => engineNone.exportVaultFile({ triggerDownload: false }),
      (err: unknown) => err instanceof StorageEngineError && err.code === 'VAULT_EXPORT_NONE_MODE'
    );
    engineNone.dispose();

    // B. Mode 2 (quick) : export portable et restauration immédiate sur un nouvel appareil vierge
    const engineQuickSrc = new StorageEngine();
    await engineQuickSrc.configureAdapter(
      {
        mode: 'browser',
        googleSheetsClientId: 'quick-portable-client.apps.googleusercontent.com',
        php: {
          bridgeUrl: 'https://mon-nas.local/storage_bridge.php',
          bearerToken: 'token-portable-mode-2',
        },
        cloud: {
          provider: 'gdrive',
          accessToken: 'ya29.portable-cloud-token',
          rootFolderPath: DEFAULT_CLOUD_ROOT_FOLDER,
        },
      },
      { mode: 'quick' }
    );
    const exportedQuick = await engineQuickSrc.exportVaultFile({ triggerDownload: false });
    assert.equal(exportedQuick.filename, VAULT_KEY_FILENAME);
    assert.equal(exportedQuick.persistenceMode, 'quick');
    engineQuickSrc.dispose();

    // Nouvel appareil totalement vierge (localStorage et sessionStorage effacés -> nouvelle seed locale !) :
    memLs.clear();
    memSs.clear();
    const engineQuickDest = new StorageEngine();
    const importedQuick = await engineQuickDest.importVaultFile(exportedQuick.jsonContent);
    assert.equal(importedQuick.persistenceMode, 'quick');
    assert.equal(importedQuick.requiresPin, false);
    assert.equal(importedQuick.activatedConfig?.php?.bearerToken, 'token-portable-mode-2');
    assert.equal(importedQuick.activatedConfig?.cloud?.accessToken, 'ya29.portable-cloud-token');
    assert.equal(
      importedQuick.activatedConfig?.googleSheetsClientId,
      'quick-portable-client.apps.googleusercontent.com'
    );
    engineQuickDest.dispose();

    // C. Mode 3 (pin) : export de l'enveloppe chiffrée AES-GCM sans fuite en clair + import verrouillé demandant le PIN
    memLs.clear();
    memSs.clear();
    const enginePinSrc = new StorageEngine();
    await enginePinSrc.configureAdapter(
      {
        mode: 'browser',
        googleSheetsClientId: 'pin-portable-client.apps.googleusercontent.com',
        webdav: {
          baseUrl: 'https://nextcloud.exemple.org/remote.php/dav/files/marc/Agendas',
          authType: 'basic',
          username: 'marc',
          password: 'ultra-secret-webdav-password',
        },
      },
      { mode: 'pin', masterPin: '9753' }
    );
    const exportedPin = await enginePinSrc.exportVaultFile({ triggerDownload: false });
    assert.equal(exportedPin.filename, VAULT_KEY_FILENAME);
    assert.equal(exportedPin.persistenceMode, 'pin');
    assert.equal(
      exportedPin.jsonContent.includes('ultra-secret-webdav-password'),
      false,
      'Aucun mot de passe ne doit apparaître en clair dans le fichier .key.json en Mode 3'
    );
    assert.ok(exportedPin.document.encryptedEnvelope?.saltBase64);
    assert.ok(exportedPin.document.encryptedEnvelope?.ivBase64);
    assert.ok(exportedPin.document.encryptedEnvelope?.ciphertextBase64);
    assert.ok(exportedPin.document.salt);
    assert.ok(exportedPin.document.iv);
    assert.ok(exportedPin.document.ciphertext);
    enginePinSrc.dispose();

    // Import sur un second appareil vierge : doit signaler requiresPin === true et rester verrouillé tant que le PIN n'est pas saisi
    memLs.clear();
    memSs.clear();
    const enginePinDest = new StorageEngine();
    const importedPin = await enginePinDest.importVaultFile(exportedPin.jsonContent);
    assert.equal(importedPin.persistenceMode, 'pin');
    assert.equal(importedPin.requiresPin, true);
    assert.equal(importedPin.activatedConfig, null);
    assert.equal(enginePinDest.vault.getStateSummary().locked, true);

    await assert.rejects(
      () => enginePinDest.unlockAndActivateSavedVault('0000'),
      (err: unknown) => err instanceof StorageEngineError && err.code === 'VAULT_INVALID_PIN'
    );

    const unlockedAfterImport = await enginePinDest.unlockAndActivateSavedVault('9753');
    assert.equal(unlockedAfterImport?.webdav?.password, 'ultra-secret-webdav-password');
    assert.equal(
      unlockedAfterImport?.googleSheetsClientId,
      'pin-portable-client.apps.googleusercontent.com'
    );
    enginePinDest.dispose();
  } finally {
    if (prevLs === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = prevLs;
    }
    if (prevSs === undefined) {
      delete (globalThis as { sessionStorage?: Storage }).sessionStorage;
    } else {
      (globalThis as { sessionStorage?: Storage }).sessionStorage = prevSs;
    }
  }
});

test('Modification 02 : déverrouillage du coffre-fort PIN au démarrage sur smartphone quasi immédiat (< 250 ms) même sur réseau lent', async () => {
  const prevFetch = globalThis.fetch;
  const prevLs = (globalThis as { localStorage?: Storage }).localStorage;
  const prevSs = (globalThis as { sessionStorage?: Storage }).sessionStorage;
  const memLs = new MemoryLocalStorage();
  const memSs = new MemoryLocalStorage();
  (globalThis as { localStorage?: Storage }).localStorage = memLs;
  (globalThis as { sessionStorage?: Storage }).sessionStorage = memSs;

  try {
    await OfflineDB.initAndLoad({
      parametres: buildTestParametres('Travail'),
      personnes: [],
      elements: [],
    });

    // Simule un serveur distant lent (3 secondes de latence réseau mobile) :
    globalThis.fetch = (async () => {
      await new Promise((r) => setTimeout(r, 3000));
      return new Response(
        JSON.stringify({
          ok: true,
          data: {
            schemaVersion: STORAGE_SCHEMA_VERSION,
            revision: 1,
            lastModified: new Date().toISOString(),
            activeAgendaId: 'travail',
            agendas: [],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    await sharedStorageEngine.vault.saveConfig(
      {
        mode: 'php',
        php: {
          bridgeUrl: 'https://lent.exemple.fr/storage_bridge.php',
          bearerToken: 'token-mobile',
        },
      },
      'pin',
      '2468'
    );
    await sharedStorageEngine.lockVault('manual');
    assert.equal(sharedStorageEngine.vault.getStateSummary().locked, true);

    const t0 = performance.now();
    const res = await StorageModeController.unlockVaultWithPin('2468', { backgroundSync: true });
    const elapsedMs = performance.now() - t0;

    assert.equal(res.config?.mode, 'php');
    assert.ok(
      elapsedMs < 250,
      `Le déverrouillage PIN avec backgroundSync doit rendre la main immédiatement (< 250 ms), mesuré : ${Math.round(elapsedMs)} ms`
    );

    await StorageModeController.resetVault();
  } finally {
    globalThis.fetch = prevFetch;
    if (prevLs === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = prevLs;
    }
    if (prevSs === undefined) {
      delete (globalThis as { sessionStorage?: Storage }).sessionStorage;
    } else {
      (globalThis as { sessionStorage?: Storage }).sessionStorage = prevSs;
    }
  }
});

function toBase64UrlForTest(bytes: Uint8Array): string {
  return Buffer.from(bytes)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

test('Lot 1 — PKCE S256 Microsoft OneDrive, échange authorization_code sans client_secret, repli identité /me/drive et cloisonnement AES-GCM Google Drive / OneDrive', async () => {
  const prevFetch = globalThis.fetch;
  const prevLs = (globalThis as { localStorage?: Storage }).localStorage;
  const prevSs = (globalThis as { sessionStorage?: Storage }).sessionStorage;
  const memLs = new MemoryLocalStorage();
  const memSs = new MemoryLocalStorage();
  (globalThis as { localStorage?: Storage }).localStorage = memLs;
  (globalThis as { sessionStorage?: Storage }).sessionStorage = memSs;

  try {
    // 1. Vérification cryptographique exacte de PKCE S256 (synchrone & asynchrone)
    const pkceSync = createOneDrivePkcePairSync();
    assert.ok(pkceSync.codeVerifier.length >= 43, 'code_verifier PKCE doit faire au moins 43 caractères');
    const subtleDigest = new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pkceSync.codeVerifier))
    );
    assert.equal(
      pkceSync.codeChallenge,
      toBase64UrlForTest(subtleDigest),
      'Le code_challenge S256 synchrone doit correspondre exactement au SHA-256 WebCrypto'
    );
    const pkceAsync = await createOneDrivePkcePair();
    assert.ok(pkceAsync.codeVerifier.length >= 43);
    assert.ok(pkceAsync.codeChallenge.length >= 43);

    // 2. Paramètres d'autorisation Microsoft Identity Platform v2.0 (/common/)
    assert.equal(
      ONEDRIVE_OAUTH_AUTHORIZE_URL,
      'https://login.microsoftonline.com/common/oauth2/v2.0/authorize'
    );
    assert.equal(
      ONEDRIVE_OAUTH_TOKEN_URL,
      'https://login.microsoftonline.com/common/oauth2/v2.0/token'
    );
    const oauthParams = buildOneDriveOAuthUrlParams({
      clientId: '11111111-2222-3333-4444-555555555555',
      redirectUri: 'https://agendas.exemple.fr/',
      oauthState: 'state_xyz_123',
      codeChallenge: pkceSync.codeChallenge,
      loginHintEmail: 'claire@outlook.com',
      mode: 'interactive',
    });
    assert.equal(oauthParams.get('response_type'), 'code');
    assert.equal(oauthParams.get('response_mode'), 'query');
    assert.equal(oauthParams.get('code_challenge_method'), 'S256');
    assert.equal(oauthParams.get('code_challenge'), pkceSync.codeChallenge);
    assert.equal(oauthParams.get('login_hint'), 'claire@outlook.com');
    assert.equal(oauthParams.get('prompt'), 'select_account');
    assert.equal(oauthParams.get('scope'), ONEDRIVE_OAUTH_SCOPE);
    assert.ok(oauthParams.get('scope')?.includes('offline_access'));
    assert.ok(oauthParams.get('scope')?.includes('Files.ReadWrite.All'));

    // 3. Échange POST /token (grant_type=authorization_code + code_verifier, zéro client_secret)
    let capturedTokenForm = '';
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url === ONEDRIVE_OAUTH_TOKEN_URL) {
        capturedTokenForm = String(init?.body ?? '');
        return new Response(
          JSON.stringify({
            access_token: 'EwB_access_initial_onedrive',
            refresh_token: 'M.R3_BAY_refresh_initial_onedrive',
            expires_in: 3600,
            scope: ONEDRIVE_OAUTH_SCOPE,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.startsWith('https://graph.microsoft.com/v1.0/me?$select=')) {
        // Compte personnel Microsoft sans champ `mail` renseigné -> déclenche le repli `/v1.0/me/drive`
        return new Response(
          JSON.stringify({
            id: 'ms_personal_uid_01',
            displayName: 'Claire Martin',
            mail: null,
            userPrincipalName: '',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.startsWith('https://graph.microsoft.com/v1.0/me/drive?$select=')) {
        return new Response(
          JSON.stringify({
            id: 'drv_perso_01',
            driveType: 'personal',
            owner: {
              user: {
                id: 'ms_personal_uid_01',
                displayName: 'Claire Martin',
                email: 'claire.perso@outlook.fr',
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/me/drive/root:/')) {
        return new Response(
          JSON.stringify({
            id: 'root_folder_item_1',
            name: DEFAULT_CLOUD_ROOT_FOLDER,
            folder: { childCount: 0 },
            parentReference: { driveId: 'drv_perso_01' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.endsWith('/children')) {
        return new Response(JSON.stringify({ id: 'backups_1', name: 'backups', folder: {} }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.startsWith('https://www.googleapis.com/oauth2/v3/userinfo') || url.includes('googleapis.com/drive/v3/about')) {
        return new Response(
          JSON.stringify({
            user: {
              permissionId: 'g_uid_01',
              emailAddress: 'claire.pro@gmail.com',
              displayName: 'Claire Google',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.startsWith('https://www.googleapis.com/drive/v3/files')) {
        return new Response(
          JSON.stringify({ files: [{ id: 'g_root_folder_01', name: DEFAULT_CLOUD_ROOT_FOLDER, mimeType: 'application/vnd.google-apps.folder' }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
    }) as typeof fetch;

    const exchanged = await exchangeOneDriveAuthCodeForTokens({
      clientId: '11111111-2222-3333-4444-555555555555',
      code: 'M.C509_AUTH_CODE_TEST',
      redirectUri: 'https://agendas.exemple.fr/',
      codeVerifier: pkceSync.codeVerifier,
    });
    const sentParams = new URLSearchParams(capturedTokenForm);
    assert.equal(sentParams.get('grant_type'), 'authorization_code');
    assert.equal(sentParams.get('code_verifier'), pkceSync.codeVerifier);
    assert.equal(sentParams.has('client_secret'), false, 'Aucun client_secret ne doit jamais être envoyé en SPA PKCE');
    assert.equal(exchanged.accessToken, 'EwB_access_initial_onedrive');
    assert.equal(exchanged.refreshToken, 'M.R3_BAY_refresh_initial_onedrive');

    // 4. Vérification du repli d'identité `/v1.0/me/drive` quand `mail` est vide
    const identity = await fetchOneDriveAccountIdentity(exchanged.accessToken);
    assert.equal(identity.email, 'claire.perso@outlook.fr');
    assert.equal(identity.displayName, 'Claire Martin');
    assert.equal(identity.oneDriveUserId, 'ms_personal_uid_01');
    assert.equal(identity.driveId, 'drv_perso_01');

    // 5. Coexistence cloisonnée Google Drive + Microsoft OneDrive sur le même navigateur et chiffrement AES-GCM 256 bits
    const engine = new StorageEngine();
    await engine.connectGoogleDriveAccount({
      accessToken: 'ya29.secret_google_drive_token_xyz',
      clientId: '999-gdrive.apps.googleusercontent.com',
      persistence: { mode: 'none' },
    });
    const odConnect = await engine.connectPersonalOneDrive({
      accessToken: exchanged.accessToken,
      refreshToken: exchanged.refreshToken,
      tokenExpiresAt: exchanged.tokenExpiresAt,
      clientId: '11111111-2222-3333-4444-555555555555',
      persistence: { mode: 'none' },
    });
    assert.equal(odConnect.sessionMeta.accountEmail, 'claire.perso@outlook.fr');
    assert.equal(odConnect.sessionMeta.hasRefreshToken, true);

    // Les deux gestionnaires conservent chacun leur jeton chiffré sans écrasement mutuel :
    const gToken = await engine.gdriveSessions.loadEncryptedTokenForProfile('default');
    const odToken = await engine.onedriveSessions.loadEncryptedTokenForProfile('default');
    assert.equal(gToken?.accessToken, 'ya29.secret_google_drive_token_xyz');
    assert.equal(odToken?.accessToken, 'EwB_access_initial_onedrive');
    assert.equal(odToken?.refreshToken, 'M.R3_BAY_refresh_initial_onedrive');

    // Vérifie que l'enveloppe brute dans IndexedDB est une chaîne JSON { v, iv, ct } sans jamais contenir les jetons en clair :
    const inspectIdb = new StandaloneIdbStore();
    const inspectSessions = new OneDriveSessionManager(inspectIdb);
    await inspectSessions.saveEncryptedTokenForProfile('default', {
      accessToken: exchanged.accessToken,
      refreshToken: exchanged.refreshToken,
      tokenExpiresAt: exchanged.tokenExpiresAt,
    });
    const rawEncRecord = await inspectIdb.getKeyVal(`${ONEDRIVE_TOKEN_ENC_PREFIX}default`);
    assert.ok(typeof rawEncRecord === 'string' && rawEncRecord.length > 20, 'L’enveloppe chiffrée AES-GCM doit être stockée');
    assert.equal(rawEncRecord.includes('EwB_access_initial_onedrive'), false);
    assert.equal(rawEncRecord.includes('M.R3_BAY_refresh_initial_onedrive'), false);

    // Purge RAM puis déchiffrement réel depuis l'enveloppe AES-GCM 256 bits :
    inspectSessions.purgeInMemoryCredentials();
    const decryptedAfterRamPurge = await inspectSessions.loadEncryptedTokenForProfile('default');
    assert.equal(decryptedAfterRamPurge?.accessToken, 'EwB_access_initial_onedrive');
    assert.equal(decryptedAfterRamPurge?.refreshToken, 'M.R3_BAY_refresh_initial_onedrive');

    // Isolation automatique d'un second compte Microsoft distinct :
    const isolatedSecondProfile = deriveIsolatedOneDriveProfileIdForAccount({
      currentProfileId: 'default',
      currentProfileOwnerKey: odConnect.sessionMeta.ownerAccountKey,
      incomingIdentity: {
        email: 'collegue.autre@entreprise.fr',
        displayName: 'Collègue M365',
        oneDriveUserId: 'entra_uid_999',
      },
    });
    assert.notEqual(isolatedSecondProfile, 'default');
    assert.ok(isolatedSecondProfile.startsWith('acct_'));

    engine.dispose();
  } finally {
    globalThis.fetch = prevFetch;
    resetSilentOneDriveRefreshCooldown();
    setSilentOneDriveRefreshOverrideForTests(null);
    if (prevLs === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = prevLs;
    }
    if (prevSs === undefined) {
      delete (globalThis as { sessionStorage?: Storage }).sessionStorage;
    } else {
      (globalThis as { sessionStorage?: Storage }).sessionStorage = prevSs;
    }
  }
});

test('Lot 1 — Rotation silencieuse du refresh_token OneDrive, réessai réactif HTTP 401, restauration du fournisseur Cloud actif et fusion 3-voies entre collègues', async () => {
  const prevFetch = globalThis.fetch;
  const prevLs = (globalThis as { localStorage?: Storage }).localStorage;
  const prevSs = (globalThis as { sessionStorage?: Storage }).sessionStorage;
  const memLs = new MemoryLocalStorage();
  const memSs = new MemoryLocalStorage();
  (globalThis as { localStorage?: Storage }).localStorage = memLs;
  (globalThis as { sessionStorage?: Storage }).sessionStorage = memSs;

  try {
    const sharedCloudFiles = new Map<string, string>();
    let tokenRefreshCalls = 0;
    let rejectFirstGraphReadWith401 = false;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const method = (init?.method || 'GET').toUpperCase();
      const authHeader =
        (init?.headers as Record<string, string> | undefined)?.Authorization || '';

      if (url === ONEDRIVE_OAUTH_TOKEN_URL) {
        tokenRefreshCalls += 1;
        const form = new URLSearchParams(String(init?.body ?? ''));
        assert.equal(form.get('grant_type'), 'refresh_token');
        return new Response(
          JSON.stringify({
            access_token: `EwB_refreshed_token_${tokenRefreshCalls}`,
            refresh_token: `M.R3_sliding_refresh_${tokenRefreshCalls}`,
            expires_in: 3600,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.startsWith('https://graph.microsoft.com/v1.0/me?$select=')) {
        const isColleagueB = authHeader.includes('token_colleague_b');
        return new Response(
          JSON.stringify({
            id: isColleagueB ? 'uid_col_b' : 'uid_col_a',
            displayName: isColleagueB ? 'Marc Collègue' : 'Alice Équipe',
            mail: isColleagueB ? 'marc@equipe.fr' : 'alice@equipe.fr',
            userPrincipalName: isColleagueB ? 'marc@equipe.fr' : 'alice@equipe.fr',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (rejectFirstGraphReadWith401 && authHeader === 'Bearer EwB_expired_token') {
        rejectFirstGraphReadWith401 = false;
        return new Response(
          JSON.stringify({ error: { code: 'InvalidAuthenticationToken' } }),
          { status: 401, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.includes('/me/drive/root:/')) {
        const afterRoot = decodeURIComponent(url.split('/me/drive/root:/')[1] || '');
        if (!afterRoot.includes('/') && afterRoot.includes('?$select=id,name,folder')) {
          return new Response(
            JSON.stringify({
              id: 'shared_root_id',
              name: 'EquipePlanning',
              remoteItem: {
                id: 'itm_shared_equipe',
                name: 'EquipePlanning',
                folder: {},
                parentReference: { driveId: 'drv_shared_equipe' },
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
      }

      if (url.includes('/drives/drv_shared_equipe/items/itm_shared_equipe')) {
        const tail = url.split('/drives/drv_shared_equipe/items/itm_shared_equipe')[1] || '';
        if (tail === '/children' && method === 'POST') {
          return new Response(JSON.stringify({ id: 'sub_ok', folder: {} }), {
            status: 201,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (tail.startsWith('/children?$select=')) {
          const entries = Array.from(sharedCloudFiles.entries()).map(([name, body]) => ({
            id: `id_${name}`,
            name,
            size: Buffer.byteLength(body, 'utf8'),
            lastModifiedDateTime: '2026-06-15T10:00:00.000Z',
          }));
          return new Response(JSON.stringify({ value: entries }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        const fileContentMatch = /^:\/([^:?]+):\/content$/.exec(tail);
        if (fileContentMatch) {
          const fname = decodeURIComponent(fileContentMatch[1]);
          if (method === 'PUT') {
            const buf =
              init?.body instanceof ArrayBuffer
                ? Buffer.from(init.body).toString('utf8')
                : String(init?.body ?? '');
            sharedCloudFiles.set(fname, buf);
            return new Response(
              JSON.stringify({
                id: `id_${fname}`,
                name: fname,
                size: Buffer.byteLength(buf, 'utf8'),
                lastModifiedDateTime: new Date().toISOString(),
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
          }
          const existing = sharedCloudFiles.get(fname);
          if (existing === undefined) {
            return new Response('Not Found', { status: 404 });
          }
          return new Response(existing, {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        const statMatch = /^:\/([^:?]+)\?\$select=/.exec(tail);
        if (statMatch) {
          const fname = decodeURIComponent(statMatch[1]);
          const existing = sharedCloudFiles.get(fname);
          if (existing === undefined) {
            return new Response('Not Found', { status: 404 });
          }
          return new Response(
            JSON.stringify({
              id: `id_${fname}`,
              name: fname,
              size: Buffer.byteLength(existing, 'utf8'),
              lastModifiedDateTime: '2026-06-15T10:00:00.000Z',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (method === 'DELETE') {
          const delMatch = /^:\/([^:?]+)$/.exec(tail);
          if (delMatch) sharedCloudFiles.delete(decodeURIComponent(delMatch[1]));
          return new Response(null, { status: 204 });
        }
      }

      return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
    }) as typeof fetch;

    // 1. Déduplication des appels concurrents de `refreshOneDriveAccessToken` + rotation du `refresh_token` glissant
    const [r1, r2] = await Promise.all([
      refreshOneDriveAccessToken({
        clientId: 'cid-onedrive-spa',
        refreshToken: 'M.R3_initial_rt',
        profileKey: 'dedupe_test',
      }),
      refreshOneDriveAccessToken({
        clientId: 'cid-onedrive-spa',
        refreshToken: 'M.R3_initial_rt',
        profileKey: 'dedupe_test',
      }),
    ]);
    assert.equal(tokenRefreshCalls, 1, 'Deux appels concurrents doivent être dédupliqués en 1 seule requête réseau');
    assert.equal(r1?.accessToken, 'EwB_refreshed_token_1');
    assert.equal(r2?.accessToken, 'EwB_refreshed_token_1');
    assert.equal(r1?.refreshToken, 'M.R3_sliding_refresh_1');

    // 2. Renouvellement proactif sur jeton proche de l'expiration + persistance dans coffre & session
    const engineA = new StorageEngine();
    await engineA.connectPersonalOneDrive({
      accessToken: 'EwB_initial_connected',
      refreshToken: 'M.R3_seed_rt',
      tokenExpiresAt: Date.now() + 3_600_000,
      clientId: 'cid-onedrive-spa',
      rootFolderName: 'EquipePlanning',
      persistence: { mode: 'quick' },
    });
    (engineA.getActiveAdapter() as CloudRestStorageAdapter).updateAccessToken(
      'EwB_soon_expiring',
      Date.now() + 60_000, // < 5 min -> déclenche le renouvellement proactif
      'M.R3_seed_rt'
    );
    const renewedProactively = await engineA.tryProactiveCloudTokenRenewal();
    assert.equal(renewedProactively, true);
    const storedAfterProactive = await engineA.onedriveSessions.loadEncryptedTokenForProfile(
      engineA.getActiveUserProfileId()
    );
    assert.equal(storedAfterProactive?.accessToken, 'EwB_refreshed_token_2');
    assert.equal(storedAfterProactive?.refreshToken, 'M.R3_sliding_refresh_2');
    assert.equal(await engineA.getLastActiveCloudProvider(), 'onedrive');

    // 3. Réessai réactif transparent sur HTTP 401 dans CloudRestStorageAdapter
    const reactiveAdapter = new CloudRestStorageAdapter(
      {
        provider: 'onedrive',
        clientId: 'cid-onedrive-spa',
        oneDriveClientId: 'cid-onedrive-spa',
        accessToken: 'EwB_expired_token',
        refreshToken: 'M.R3_sliding_refresh_2',
        tokenExpiresAt: Date.now() + 3_600_000,
        rootFolderName: 'EquipePlanning',
      },
      async (cfg) =>
        refreshOneDriveAccessToken({
          clientId: cfg.oneDriveClientId || cfg.clientId,
          refreshToken: cfg.refreshToken,
          profileKey: 'reactive_401',
        })
    );
    rejectFirstGraphReadWith401 = true;
    const readyAfter401 = await reactiveAdapter.isReady();
    assert.equal(readyAfter401, true);
    assert.equal(reactiveAdapter.getCloudConfigSnapshot().accessToken, 'EwB_refreshed_token_3');

    // 4. Restauration du dernier fournisseur Cloud actif (`onedrive`) par bascule de profil et au redémarrage du coffre
    await engineA.switchUserProfile('profil_temporaire_vide');
    assert.equal(engineA.getActiveAdapter().mode, 'browser');
    await engineA.onedriveSessions.setActiveProfileId('default');
    const restoredProviderOnIdb = await engineA.restoreLastActiveCloudSessionIfAny();
    assert.equal(restoredProviderOnIdb, 'onedrive');
    assert.equal(engineA.getOneDriveSessionMeta()?.accountEmail, 'alice@equipe.fr');

    const bootEngine = new StorageEngine();
    const bootVaultCfg = await bootEngine.unlockAndActivateSavedVault();
    assert.equal(bootVaultCfg?.mode, 'cloud');
    assert.equal(bootVaultCfg?.cloud?.provider, 'onedrive');
    assert.equal(await bootEngine.getLastActiveCloudProvider(), 'onedrive');
    bootEngine.dispose();

    // 5. Consolidation silencieuse 3-voies entre 2 collègues travaillant sur le même dossier partagé OneDrive
    const elemBase = {
      id_element: 1,
      selection: false,
      titre_element: 'Point hebdomadaire initial',
      date_prevue: '2026-06-15',
      priorite: 'Normale',
      statut: 'Active',
      recursif: false,
      duree_prevue: 0,
      duree_reelle: 0,
      id_responsable: 1,
    };
    const rev1 = await engineA.saveAgenda({
      agendaId: 'planning_equipe',
      nom: 'Planning Équipe',
      parametres: buildTestParametres('Planning Équipe'),
      personnes: [],
      elements: [elemBase],
    });
    assert.equal(rev1.revision, 1);

    // Collègue B ouvre le même dossier partagé OneDrive et lit la base commune (révision 1) :
    const prevLsB = memLs;
    const memLsColleagueB = new MemoryLocalStorage();
    (globalThis as { localStorage?: Storage }).localStorage = memLsColleagueB;
    const engineB = new StorageEngine();
    await engineB.connectPersonalOneDrive({
      accessToken: 'EwB_token_colleague_b',
      refreshToken: 'M.R3_colleague_b',
      tokenExpiresAt: Date.now() + 3_600_000,
      clientId: 'cid-onedrive-spa',
      rootFolderName: 'EquipePlanning',
      profileId: 'profil_marc_b',
      persistence: { mode: 'none' },
    });
    const initialReadB = await engineB.loadAgenda('planning_equipe');
    assert.equal(initialReadB?.revision, 1);
    assert.equal(initialReadB?.elements.length, 1);

    // Collègue A enregistre un nouvel élément pendant que Collègue B prépare le sien :
    (globalThis as { localStorage?: Storage }).localStorage = prevLsB;
    const elemAlice = {
      id_element: 2,
      selection: false,
      titre_element: 'Préparation support client',
      date_prevue: '2026-06-16',
      priorite: 'Importante',
      statut: 'Active',
      recursif: false,
      duree_prevue: 0,
      duree_reelle: 0,
      id_responsable: 1,
    };
    await engineA.saveAgenda({
      agendaId: 'planning_equipe',
      nom: 'Planning Équipe',
      revision: 1,
      parametres: buildTestParametres('Planning Équipe'),
      personnes: [],
      elements: [elemBase, elemAlice],
    });
    await engineA.compactPendingFastOps('planning_equipe');

    // Collègue B sauvegarde sa propre addition (y compris avec collision d'id_element #2) à partir de la révision 1 :
    (globalThis as { localStorage?: Storage }).localStorage = memLsColleagueB;
    const elemMarc = {
      id_element: 2,
      selection: false,
      titre_element: 'Audit sécurité infrastructure',
      date_prevue: '2026-06-17',
      priorite: 'Urgente',
      statut: 'Active',
      recursif: false,
      duree_prevue: 0,
      duree_reelle: 0,
      id_responsable: 1,
    };
    const mergedDoc = await engineB.saveAgenda({
      agendaId: 'planning_equipe',
      nom: 'Planning Équipe',
      revision: 1,
      parametres: buildTestParametres('Planning Équipe'),
      personnes: [],
      elements: [elemBase, elemMarc],
    });

    const mergedTitles = mergedDoc.elements.map((el) => el.titre_element).sort();
    assert.deepEqual(
      mergedTitles,
      [
        'Audit sécurité infrastructure',
        'Point hebdomadaire initial',
        'Préparation support client',
      ],
      'La consolidation silencieuse 3-voies sur dossier partagé OneDrive doit préserver les éléments des deux collègues'
    );

    engineA.dispose();
    engineB.dispose();
  } finally {
    globalThis.fetch = prevFetch;
    resetSilentOneDriveRefreshCooldown();
    setSilentOneDriveRefreshOverrideForTests(null);
    if (prevLs === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = prevLs;
    }
    if (prevSs === undefined) {
      delete (globalThis as { sessionStorage?: Storage }).sessionStorage;
    } else {
      (globalThis as { sessionStorage?: Storage }).sessionStorage = prevSs;
    }
  }
});

test('Lot 1 — Microsoft Graph createUploadSession (> 3,8 Mo par tranches de 3 276 800 octets sans Authorization sur uploadUrl), pagination @odata.nextLink et résilience HTTP 429 / 423', async () => {
  const prevFetch = globalThis.fetch;
  setCloudTransientRetryDelaysForTests([5, 10]);

  try {
    assert.equal(ONEDRIVE_LARGE_UPLOAD_THRESHOLD_BYTES, 3_800_000);
    assert.equal(ONEDRIVE_UPLOAD_CHUNK_SIZE_BYTES, 3_276_800);
    assert.equal(
      ONEDRIVE_UPLOAD_CHUNK_SIZE_BYTES % (320 * 1024),
      0,
      'Chaque tranche Microsoft Graph doit être un multiple exact de 320 KiB'
    );

    const uploadSessionCalls: Array<{ url: string; body: string }> = [];
    const chunkPutCalls: Array<{
      url: string;
      contentRange: string;
      contentLength: string;
      hasAuthHeader: boolean;
      byteLength: number;
    }> = [];
    let failSecondChunkOnceWith503 = true;
    let transient429Remaining = 2;
    let transient423Remaining = 1;
    let forceAlways429 = false;
    let forceAlways423 = false;

    const mediaSha1 = sha256Hex(new Uint8Array([1, 2, 3]));
    const mediaSha2 = sha256Hex(new Uint8Array([4, 5, 6]));
    const mediaSha3 = sha256Hex(new Uint8Array([7, 8, 9]));

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const method = (init?.method || 'GET').toUpperCase();
      const headersRecord = (init?.headers || {}) as Record<string, string>;

      // 1. URL pré-signée Azure Blob d'une session `createUploadSession`
      if (url.startsWith('https://onedrive-upload.blob.core.windows.net/session/')) {
        const hasAuth = Object.keys(headersRecord).some(
          (k) => k.toLowerCase() === 'authorization'
        );
        const bodyBuf =
          init?.body instanceof ArrayBuffer ? new Uint8Array(init.body) : new Uint8Array(0);
        const contentRange = headersRecord['Content-Range'] || '';
        chunkPutCalls.push({
          url,
          contentRange,
          contentLength: headersRecord['Content-Length'] || '',
          hasAuthHeader: hasAuth,
          byteLength: bodyBuf.byteLength,
        });

        if (failSecondChunkOnceWith503 && contentRange.startsWith('bytes 3276800-')) {
          failSecondChunkOnceWith503 = false;
          return new Response('Service Unavailable', { status: 503 });
        }

        const isLastChunk = contentRange.includes(`/${contentRange.split('/')[1]}`) &&
          contentRange.startsWith('bytes 3276800-');
        return new Response(
          isLastChunk
            ? JSON.stringify({
                id: 'uploaded_large_id',
                size: Number(contentRange.split('/')[1] || bodyBuf.byteLength),
                lastModifiedDateTime: '2026-07-01T12:00:00.000Z',
              })
            : JSON.stringify({ nextExpectedRanges: ['3276800-'] }),
          {
            status: isLastChunk ? 201 : 202,
            headers: { 'Content-Type': 'application/json' },
          }
        );
      }

      if (forceAlways429) {
        return new Response('Too Many Requests', {
          status: 429,
          headers: { 'Retry-After': '0' },
        });
      }
      if (forceAlways423) {
        return new Response('Locked', { status: 423 });
      }
      if (url.includes('agenda_rate_limited.json') && transient429Remaining > 0) {
        transient429Remaining -= 1;
        return new Response('Too Many Requests', {
          status: 429,
          headers: { 'Retry-After': '0.005' },
        });
      }
      if (url.includes('agenda_locked.json') && transient423Remaining > 0) {
        transient423Remaining -= 1;
        return new Response('Resource Locked by OneDrive Desktop', { status: 423 });
      }

      if (url.endsWith(':/createUploadSession') && method === 'POST') {
        const rawBody = String(init?.body ?? '');
        uploadSessionCalls.push({ url, body: rawBody });
        return new Response(
          JSON.stringify({
            uploadUrl: 'https://onedrive-upload.blob.core.windows.net/session/presigned_sas_123',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      // Pagination `@odata.nextLink` sur 3 pages (racine, backups et medias) :
      if (url.includes('/backups:/children')) {
        return new Response(
          JSON.stringify({
            value: [{ name: 'backup_20260701_080000.zip', size: 1200, lastModifiedDateTime: '2026-07-01T08:00:00.000Z' }],
            '@odata.nextLink': 'https://graph.microsoft.com/v1.0/drives/drv_1/backups_page_2',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url === 'https://graph.microsoft.com/v1.0/drives/drv_1/backups_page_2') {
        return new Response(
          JSON.stringify({
            value: [{ name: 'backup_20260701_090000.zip', size: 1300, lastModifiedDateTime: '2026-07-01T09:00:00.000Z' }],
            '@odata.nextLink': 'https://graph.microsoft.com/v1.0/drives/drv_1/backups_page_3',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url === 'https://graph.microsoft.com/v1.0/drives/drv_1/backups_page_3') {
        return new Response(
          JSON.stringify({
            value: [{ name: 'backup_20260701_100000.zip', size: 1400, lastModifiedDateTime: '2026-07-01T10:00:00.000Z' }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.includes('/medias:/children')) {
        return new Response(
          JSON.stringify({
            value: [{ name: `${mediaSha1}.png` }],
            '@odata.nextLink': 'https://graph.microsoft.com/v1.0/drives/drv_1/medias_page_2',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url === 'https://graph.microsoft.com/v1.0/drives/drv_1/medias_page_2') {
        return new Response(
          JSON.stringify({
            value: [{ name: `${mediaSha2}.jpg` }],
            '@odata.nextLink': 'https://graph.microsoft.com/v1.0/drives/drv_1/medias_page_3',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url === 'https://graph.microsoft.com/v1.0/drives/drv_1/medias_page_3') {
        return new Response(
          JSON.stringify({
            value: [{ name: `${mediaSha3}.webp` }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.includes(':/children?$select=id,name,size,lastModifiedDateTime')) {
        return new Response(
          JSON.stringify({
            value: [{ id: '1', name: 'index_agendas.json', size: 210, lastModifiedDateTime: '2026-07-01T08:00:00.000Z' }],
            '@odata.nextLink': 'https://graph.microsoft.com/v1.0/drives/drv_1/root_page_2',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url === 'https://graph.microsoft.com/v1.0/drives/drv_1/root_page_2') {
        return new Response(
          JSON.stringify({
            value: [{ id: '2', name: 'agenda_un.json', size: 540, lastModifiedDateTime: '2026-07-01T08:05:00.000Z' }],
            '@odata.nextLink': 'https://graph.microsoft.com/v1.0/drives/drv_1/root_page_3',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url === 'https://graph.microsoft.com/v1.0/drives/drv_1/root_page_3') {
        return new Response(
          JSON.stringify({
            value: [{ id: '3', name: 'agenda_deux.json', size: 610, lastModifiedDateTime: '2026-07-01T08:10:00.000Z' }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.includes('agenda_rate_limited.json') || url.includes('agenda_locked.json')) {
        return new Response(
          JSON.stringify({ size: 320, lastModifiedDateTime: '2026-07-01T11:00:00.000Z' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (method === 'POST' && url.endsWith('/children')) {
        return new Response(JSON.stringify({ id: 'folder_ok', folder: {} }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      return new Response(
        JSON.stringify({ id: 'root_ok', name: DEFAULT_CLOUD_ROOT_FOLDER, folder: {} }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const adapter = new CloudRestStorageAdapter({
      provider: 'onedrive',
      accessToken: 'EwB_graph_token_valid',
      rootFolderName: DEFAULT_CLOUD_ROOT_FOLDER,
      cachedOneDriveRootTarget: {
        kind: 'meRootPath',
        folderName: DEFAULT_CLOUD_ROOT_FOLDER,
      },
    });

    // A. Sauvegarde ZIP > 3,8 Mo (4 000 000 octets) -> createUploadSession + 2 tranches + réessai 503 sur la 2e tranche
    const largeZipBytes = new Uint8Array(4_000_000);
    largeZipBytes.fill(0x5a);
    const savedZipMeta = await adapter.writeBackupZip('backup_20260701_120000.zip', largeZipBytes);
    assert.equal(savedZipMeta.size, 4_000_000);
    assert.equal(uploadSessionCalls.length, 1);
    assert.deepEqual(JSON.parse(uploadSessionCalls[0].body), {
      item: { '@microsoft.graph.conflictBehavior': 'replace' },
    });
    // 1re tranche (202) + 2e tranche échouée en 503 + 2e tranche réessayée (201) = 3 PUT
    assert.equal(chunkPutCalls.length, 3);
    assert.equal(chunkPutCalls[0].contentRange, 'bytes 0-3276799/4000000');
    assert.equal(chunkPutCalls[0].byteLength, 3_276_800);
    assert.equal(chunkPutCalls[1].contentRange, 'bytes 3276800-3999999/4000000');
    assert.equal(chunkPutCalls[2].contentRange, 'bytes 3276800-3999999/4000000');
    assert.equal(chunkPutCalls[2].byteLength, 4_000_000 - 3_276_800);
    assert.equal(
      chunkPutCalls.every((c) => c.hasAuthHeader === false),
      true,
      'Aucun en-tête Authorization ne doit être envoyé sur uploadUrl pré-signée Azure Blob'
    );

    // B. Écriture JSON > 3,8 Mo -> bascule également automatiquement sur createUploadSession
    const hugeNote = 'X'.repeat(3_900_000);
    await adapter.writeJson('agenda_volumineux.json', {
      schemaVersion: STORAGE_SCHEMA_VERSION,
      agendaId: 'volumineux',
      nom: 'Agenda Volumineux',
      revision: 1,
      lastModified: '2026-07-01T12:00:00.000Z',
      parametres: buildTestParametres('Agenda Volumineux'),
      personnes: [],
      elements: [
        {
          id_unique: 'el_large',
          élément_nom: 'Élément documenté',
          notes: hugeNote,
        },
      ],
    });
    assert.equal(uploadSessionCalls.length, 2, 'writeJson > 3,8 Mo doit passer par createUploadSession');

    // C. Pagination `@odata.nextLink` multi-pages (racine, backups, medias) sans troncature
    const peeked = await adapter.peekRemoteFileChanges();
    assert.deepEqual(
      Array.from(peeked?.keys() ?? []).sort(),
      ['agenda_deux.json', 'agenda_un.json', 'index_agendas.json']
    );
    const backups = await adapter.listBackups();
    assert.equal(backups.length, 3);
    const medias = await adapter.listMediaFiles();
    assert.equal(medias.length, 3);

    // D. Résilience HTTP 429 (throttling) et HTTP 423 (Locked) : succès après réessai borné
    const statAfter429 = await adapter.statJson('agenda_rate_limited.json');
    assert.equal(statAfter429?.exists, true);
    assert.equal(transient429Remaining, 0);

    const statAfter423 = await adapter.statJson('agenda_locked.json');
    assert.equal(statAfter423?.exists, true);
    assert.equal(transient423Remaining, 0);

    // Et erreur typée explicite si le verrouillage ou le throttling persiste au-delà des 2 réessais :
    forceAlways429 = true;
    await assert.rejects(
      () => adapter.statJson('agenda_un.json'),
      (err: unknown) => err instanceof StorageEngineError && err.code === 'CLOUD_RATE_LIMITED'
    );
    forceAlways429 = false;

    forceAlways423 = true;
    await assert.rejects(
      () => adapter.statJson('agenda_un.json'),
      (err: unknown) => err instanceof StorageEngineError && err.code === 'CLOUD_RESOURCE_LOCKED'
    );
  } finally {
    globalThis.fetch = prevFetch;
    setCloudTransientRetryDelaysForTests(null);
  }
});

test('Lot 1 — Dossiers partagés entre collègues sur Microsoft OneDrive (raccourci remoteItem, sharedWithMe, driveId!itemId / URL) et Google Drive (shortcut, sharedWithMe, URL supportsAllDrives)', async () => {
  const prevFetch = globalThis.fetch;

  try {
    const requestedUrls: Array<{ method: string; url: string }> = [];

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const method = (init?.method || 'GET').toUpperCase();
      requestedUrls.push({ method, url });

      // ---- Mocks Microsoft OneDrive ----
      if (url.startsWith('https://graph.microsoft.com/v1.0/me/drive/root:/RaccourciEquipe?')) {
        return new Response(
          JSON.stringify({
            id: 'local_shortcut_id',
            name: 'RaccourciEquipe',
            remoteItem: {
              id: 'itm_col_shortcut_01',
              name: 'RaccourciEquipe',
              folder: {},
              parentReference: { driveId: 'drv_col_shortcut_01' },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.startsWith('https://graph.microsoft.com/v1.0/me/drive/root:/DossierViaSharedWithMe?')) {
        return new Response('Not Found in personal root', { status: 404 });
      }
      if (url.startsWith('https://graph.microsoft.com/v1.0/me/drive/sharedWithMe?')) {
        return new Response(
          JSON.stringify({
            value: [
              {
                id: 'shared_entry_02',
                name: 'DossierViaSharedWithMe',
                remoteItem: {
                  id: 'itm_col_shared_02',
                  name: 'DossierViaSharedWithMe',
                  folder: {},
                  parentReference: { driveId: 'drv_col_shared_02' },
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.startsWith('https://graph.microsoft.com/v1.0/drives/FE0123456789/items/FE0123456789!442?')) {
        return new Response(
          JSON.stringify({
            id: 'FE0123456789!442',
            name: 'AgendasDirection',
            folder: {},
            parentReference: { driveId: 'FE0123456789' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.startsWith('https://graph.microsoft.com/v1.0/drives/')) {
        if (method === 'POST' && url.endsWith('/children')) {
          return new Response(JSON.stringify({ id: 'sub_created', folder: {} }), {
            status: 201,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (method === 'PUT' && url.endsWith(':/content')) {
          return new Response(
            JSON.stringify({ size: 256, lastModifiedDateTime: '2026-07-02T09:00:00.000Z' }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(JSON.stringify({ value: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      // ---- Mocks Google Drive v3 ----
      if (
        url.startsWith(
          'https://www.googleapis.com/drive/v3/files/1SharedFolderIdAbcDef123456?'
        )
      ) {
        return new Response(
          JSON.stringify({
            id: '1SharedFolderIdAbcDef123456',
            name: 'PartageUrlDirecte',
            mimeType: 'application/vnd.google-apps.folder',
            trashed: false,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.startsWith('https://www.googleapis.com/drive/v3/files?q=')) {
        const decodedQ = decodeURIComponent(new URL(url).searchParams.get('q') || '');
        if (decodedQ.includes("name = 'GDriveShortcutColleague'") && decodedQ.includes("'root' in parents")) {
          return new Response(
            JSON.stringify({
              files: [
                {
                  id: 'shortcut_file_id',
                  name: 'GDriveShortcutColleague',
                  mimeType: 'application/vnd.google-apps.shortcut',
                  shortcutDetails: {
                    targetId: 'gdrive_target_shared_folder_01',
                    targetMimeType: 'application/vnd.google-apps.folder',
                  },
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (decodedQ.includes("name = 'GDriveSharedWithMeOnly'") && decodedQ.includes("'root' in parents")) {
          return new Response(JSON.stringify({ files: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (decodedQ.includes("name = 'GDriveSharedWithMeOnly'") && decodedQ.includes('sharedWithMe = true')) {
          return new Response(
            JSON.stringify({
              files: [
                {
                  id: 'gdrive_shared_with_me_folder_02',
                  name: 'GDriveSharedWithMeOnly',
                  mimeType: 'application/vnd.google-apps.folder',
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(JSON.stringify({ files: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (url.startsWith('https://www.googleapis.com/upload/drive/v3/files')) {
        return new Response(
          JSON.stringify({
            id: 'uploaded_gdrive_json_1',
            name: 'index_agendas.json',
            size: '180',
            modifiedTime: '2026-07-02T09:30:00.000Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
    }) as typeof fetch;

    // 1. OneDrive — Raccourci `remoteItem` ajouté dans Mes fichiers : routage `/drives/drv_col_shortcut_01/items/itm_col_shortcut_01`
    const odShortcut = new CloudRestStorageAdapter({
      provider: 'onedrive',
      accessToken: 'EwB_od_1',
      rootFolderName: 'RaccourciEquipe',
    });
    await odShortcut.writeJson('index_agendas.json', {
      schemaVersion: STORAGE_SCHEMA_VERSION,
      revision: 1,
      lastModified: '2026-07-02T09:00:00.000Z',
      activeAgendaId: 'equipe',
      agendas: [],
    });
    assert.deepEqual(odShortcut.getCachedOneDriveRootTarget(), {
      kind: 'driveItem',
      driveId: 'drv_col_shortcut_01',
      itemId: 'itm_col_shortcut_01',
      folderName: 'RaccourciEquipe',
      isShared: true,
    });
    assert.equal(
      requestedUrls.some(
        (r) =>
          r.method === 'PUT' &&
          r.url ===
            'https://graph.microsoft.com/v1.0/drives/drv_col_shortcut_01/items/itm_col_shortcut_01:/index_agendas.json:/content'
      ),
      true
    );

    // 2. OneDrive — Dossier absent de `/me/drive/root` mais trouvé dans `/me/drive/sharedWithMe` : AUCUNE création dans `/me/drive/root/children`
    requestedUrls.length = 0;
    const odSharedWithMe = new CloudRestStorageAdapter({
      provider: 'onedrive',
      accessToken: 'EwB_od_2',
      rootFolderName: 'DossierViaSharedWithMe',
    });
    await odSharedWithMe.isReady();
    assert.deepEqual(odSharedWithMe.getCachedOneDriveRootTarget(), {
      kind: 'driveItem',
      driveId: 'drv_col_shared_02',
      itemId: 'itm_col_shared_02',
      folderName: 'DossierViaSharedWithMe',
      isShared: true,
    });
    assert.equal(
      requestedUrls.some(
        (r) => r.method === 'POST' && r.url.endsWith('/me/drive/root/children')
      ),
      false,
      'Ne doit jamais créer à tort un dossier personnel vide homonyme quand un dossier partagé existe dans sharedWithMe'
    );

    // 3. OneDrive — URL explicite de partage (`resid=...&cid=...`) et syntaxe `driveId!itemId`
    const odExplicitUrl = new CloudRestStorageAdapter({
      provider: 'onedrive',
      accessToken: 'EwB_od_3',
      rootFolderName: 'https://onedrive.live.com/?resid=FE0123456789!442&cid=FE0123456789',
    });
    await odExplicitUrl.isReady();
    assert.equal(odExplicitUrl.getResolvedRootFolderName(), 'AgendasDirection');
    assert.deepEqual(odExplicitUrl.getCachedOneDriveRootTarget(), {
      kind: 'driveItem',
      driveId: 'FE0123456789',
      itemId: 'FE0123456789!442',
      folderName: 'AgendasDirection',
      isShared: true,
    });

    // 4. Google Drive — Raccourci (`application/vnd.google-apps.shortcut`) vers le dossier d'un collègue
    const gdShortcut = new CloudRestStorageAdapter({
      provider: 'gdrive',
      accessToken: 'ya29.gd_1',
      rootFolderName: 'GDriveShortcutColleague',
    });
    await gdShortcut.isReady();
    assert.equal(gdShortcut.getCachedRootFolderId(), 'gdrive_target_shared_folder_01');

    // 5. Google Drive — Dossier partagé dans `Partagés avec moi` (`sharedWithMe = true`) sans raccourci dans `Mon Drive`
    requestedUrls.length = 0;
    const gdShared = new CloudRestStorageAdapter({
      provider: 'gdrive',
      accessToken: 'ya29.gd_2',
      rootFolderName: 'GDriveSharedWithMeOnly',
    });
    await gdShared.isReady();
    assert.equal(gdShared.getCachedRootFolderId(), 'gdrive_shared_with_me_folder_02');
    assert.equal(
      requestedUrls.some(
        (r) => r.method === 'POST' && r.url.startsWith('https://www.googleapis.com/drive/v3/files')
      ),
      false,
      'Ne doit jamais créer un dossier vide dans root si le dossier existe dans Partagés avec moi'
    );

    // 6. Google Drive — Lien explicite `https://drive.google.com/drive/folders/<ID>` + `supportsAllDrives=true`
    requestedUrls.length = 0;
    const gdUrl = new CloudRestStorageAdapter({
      provider: 'gdrive',
      accessToken: 'ya29.gd_3',
      rootFolderName: 'https://drive.google.com/drive/folders/1SharedFolderIdAbcDef123456?usp=sharing',
    });
    await gdUrl.writeJson('index_agendas.json', {
      schemaVersion: STORAGE_SCHEMA_VERSION,
      revision: 1,
      lastModified: '2026-07-02T09:30:00.000Z',
      activeAgendaId: 'equipe',
      agendas: [],
    });
    assert.equal(gdUrl.getCachedRootFolderId(), '1SharedFolderIdAbcDef123456');
    assert.equal(gdUrl.getResolvedRootFolderName(), 'PartageUrlDirecte');
    assert.equal(
      requestedUrls.every((r) => r.url.includes('supportsAllDrives=true')),
      true,
      'Tous les appels Google Drive v3 doivent inclure supportsAllDrives=true'
    );
  } finally {
    globalThis.fetch = prevFetch;
  }
});

