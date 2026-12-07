/**
 * @file standaloneCore.ts
 * @description Instances partagées des moteurs autonomes (Étape 1 + Étape 2 + Étape 3) :
 * - `storageEngine` (`StorageEngine` : 5 modes `fsa`, `browser`, `php`, `webdav`, `cloud` + coffre-fort Web Crypto)
 * - `backupZipManager` (`BackupZipManager` : `.zip` natif + purge auto `maxServerBackups`)
 * - `googleSheetsEngine` (`GoogleSheetsHybridEngine` : REST v4 OAuth2 sur http(s) / `.xlsx|.xls|.csv` sur `file://`)
 * - `legacyMigrationEngine` (`LegacyMigrationEngine` : assistant de conversion des données v1.6.3.2 vers JSON)
 */

import { appActivityTracker } from './activityTracker.ts';
import {
  CloudRestStorageAdapter,
  FsaStorageAdapter,
  PhpBridgeStorageAdapter,
  StorageEngine,
  StorageEngineError,
  WebDavStorageAdapter,
  type CloudProviderKind,
  type ConflictResolutionChoice,
  type StorageSyncStatus,
  type StorageVaultConfig,
  type VersionConflictContext,
} from './storageEngine.ts';
import {
  BackupZipManager,
  GoogleSheetsHybridEngine,
  LegacyMigrationEngine,
} from './autonomousEngines.ts';
import { DEFAULT_MAX_SERVER_BACKUPS } from './logic.ts';

export interface PendingConflictRequest {
  id: string;
  conflict: VersionConflictContext<unknown>;
  resolve: (choice: ConflictResolutionChoice) => void;
}

let activeConflictRequest: PendingConflictRequest | null = null;

export function getActiveConflictRequest(): PendingConflictRequest | null {
  return activeConflictRequest;
}

export function resolveActiveConflictRequest(choice: ConflictResolutionChoice): boolean {
  if (!activeConflictRequest) return false;
  const req = activeConflictRequest;
  activeConflictRequest = null;
  req.resolve(choice);
  return true;
}

const hasBrowserRuntimeDom =
  typeof window !== 'undefined' && typeof document !== 'undefined';

export const storageEngine = new StorageEngine({
  ...(hasBrowserRuntimeDom ? { defaultMode: 'fsa' as const } : {}),
  onStatusChange: (status: StorageSyncStatus) => {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      try {
        window.dispatchEvent(new CustomEvent('standalone-storage-status', { detail: status }));
      } catch {
        // Environnement sans DOM
      }
    }
  },
  onRemoteReload: (payload) => {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      try {
        window.dispatchEvent(new CustomEvent('standalone-remote-reload', { detail: payload }));
      } catch {
        // Environnement sans DOM
      }
    }
  },
  onVaultLocked: (payload) => {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      try {
        window.dispatchEvent(new CustomEvent('standalone-vault-locked', { detail: payload }));
      } catch {
        // Environnement sans DOM
      }
    }
  },
});

export const backupZipManager = new BackupZipManager(storageEngine, {
  maxServerBackups: DEFAULT_MAX_SERVER_BACKUPS,
});

export const googleSheetsEngine = new GoogleSheetsHybridEngine({
  storageEngine,
});

export const legacyMigrationEngine = new LegacyMigrationEngine(storageEngine);

export const STORAGE_MODE_LABELS: Record<StorageVaultConfig['mode'], string> = {
  browser: 'Navigateur universel (IndexedDB local)',
  fsa: 'Dossier local PC / Mac (File System Access)',
  php: 'Serveur Web PHP (storage_bridge.php)',
  webdav: 'Serveur WebDAV sans script',
  cloud: 'Cloud distant (Google Drive / OneDrive)',
};

/**
 * Teste une configuration de stockage candidate sans modifier l'adaptateur actif.
 */
export async function testStorageConfigConnection(
  config: StorageVaultConfig
): Promise<{ ok: boolean; message: string }> {
  return appActivityTracker.trackPromise('connect', 'Test de connexion en cours…', async () => {
    try {
    switch (config.mode) {
      case 'browser':
        return {
          ok: true,
          message: 'Stockage local universel IndexedDB opérationnel sur cet appareil.',
        };
      case 'fsa': {
        if (!FsaStorageAdapter.isSupported()) {
          return {
            ok: false,
            message:
              'Votre navigateur ne supporte pas showDirectoryPicker(). Utilisez Chrome / Edge ou l\'export/import d\'archives locales .zip.',
          };
        }
        const active = storageEngine.getActiveAdapter();
        if (active instanceof FsaStorageAdapter) {
          if (FsaStorageAdapter.isBrowserUserActivationActive()) {
            await storageEngine.resumeFsaSessionOnUserGesture().catch(() => false);
          }
          const ready = await active.isReady();
          const folderLabel = active.getDirectoryName();
          return ready
            ? {
                ok: true,
                message: folderLabel
                  ? `Dossier « ${folderLabel} » accessible en lecture et écriture.`
                  : 'Dossier lié accessible en lecture et écriture.',
              }
            : {
                ok: false,
                message: 'Veuillez sélectionner un dossier ou accorder la permission d\'écriture.',
              };
        }
        return {
          ok: true,
          message: 'API File System Access supportée. Cliquez sur « Choisir un dossier » pour lier le répertoire.',
        };
      }
      case 'php': {
        if (!config.php?.bridgeUrl?.trim() || !config.php?.bearerToken?.trim()) {
          return {
            ok: false,
            message: 'Veuillez renseigner l\'URL de storage_bridge.php et le jeton secret Bearer.',
          };
        }
        const adapter = new PhpBridgeStorageAdapter(config.php);
        const ready = await adapter.isReady();
        return ready
          ? { ok: true, message: 'Connexion réussie au script storage_bridge.php (authentification Bearer validée).' }
          : {
              ok: false,
              message: 'Échec de connexion à storage_bridge.php (vérifiez l\'URL, le jeton Bearer ou le CORS).',
            };
      }
      case 'webdav': {
        if (!config.webdav?.baseUrl?.trim()) {
          return { ok: false, message: 'Veuillez renseigner l\'URL du dossier serveur WebDAV.' };
        }
        const adapter = new WebDavStorageAdapter(config.webdav);
        const ready = await adapter.isReady();
        return ready
          ? { ok: true, message: 'Connexion réussie au serveur WebDAV (PROPFIND validé).' }
          : {
              ok: false,
              message: 'Échec de connexion WebDAV (vérifiez l\'URL, les identifiants ou les en-têtes CORS du serveur).',
            };
      }
      case 'cloud': {
        if (!config.cloud?.accessToken?.trim()) {
          return {
            ok: false,
            message: 'Veuillez saisir un jeton d\'accès OAuth2 ou cliquer sur « Obtenir un jeton OAuth2 ».',
          };
        }
        const adapter = new CloudRestStorageAdapter(config.cloud);
        const ready = await adapter.isReady();
        const providerName = config.cloud.provider === 'onedrive' ? 'Microsoft OneDrive' : 'Google Drive';
        const resolvedFolder = adapter.getResolvedRootFolderName();
        return ready
          ? { ok: true, message: `Connexion réussie à ${providerName} (dossier /${resolvedFolder}/ prêt).` }
          : {
              ok: false,
              message: `Échec d'accès à ${providerName} (jeton expiré ou permissions insuffisantes).`,
            };
      }
      default:
        return { ok: false, message: 'Mode de stockage inconnu.' };
    }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return { ok: false, message: msg };
    }
  });
}

/**
 * Ouvre une popup OAuth2 standard (sans SDK externe) pour obtenir un jeton d'accès
 * Google Drive (`drive.file`) ou Microsoft OneDrive (`Files.ReadWrite`) lorsque l'app
 * est servie en `http://` ou `https://`.
 */
export async function openCloudStorageOAuthPopup(
  provider: CloudProviderKind,
  clientId: string
): Promise<{ accessToken: string; refreshToken?: string; expiresInSeconds: number }> {
  if (provider === 'onedrive') {
    const cleanOneDriveClientId = String(clientId || '').trim();
    const resPromise = storageEngine.openInteractiveOneDriveOAuth({
      clientId: cleanOneDriveClientId || undefined,
    });
    return appActivityTracker.trackPromise('connect', 'Authentification Microsoft OneDrive en cours…', async () => {
      const pkceRes = await resPromise;
      return {
        accessToken: pkceRes.accessToken,
        refreshToken: pkceRes.refreshToken,
        expiresInSeconds: pkceRes.expiresInSec,
      };
    });
  }

  return appActivityTracker.trackPromise('connect', 'Authentification Cloud en cours…', async () => {
  if (typeof window === 'undefined' || window.location.protocol === 'file:') {
    throw new StorageEngineError(
      'L\'authentification popup OAuth2 nécessite http:// ou https:// (impossible depuis file://). Collez directement un jeton d\'accès ou utilisez un hébergement local/web.',
      'CLOUD_OAUTH_FILE_PROTOCOL'
    );
  }
  const cleanClientId = String(clientId || '').trim();
  if (!cleanClientId) {
    throw new StorageEngineError(
      'Veuillez renseigner le Client ID OAuth2 de votre application Cloud avant d\'ouvrir la fenêtre de connexion.',
      'CLOUD_OAUTH_MISSING_CLIENT_ID'
    );
  }

  const redirectUri = `${window.location.origin}${window.location.pathname}`;
  const stateBytes = new Uint8Array(12);
  globalThis.crypto.getRandomValues(stateBytes);
  const expectedState = Array.from(stateBytes, (b) => b.toString(16).padStart(2, '0')).join('');

  const authUrl = (() => {
    const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    u.searchParams.set('client_id', cleanClientId);
    u.searchParams.set('redirect_uri', redirectUri);
    u.searchParams.set('response_type', 'token');
    u.searchParams.set('scope', 'https://www.googleapis.com/auth/drive');
    u.searchParams.set('include_granted_scopes', 'true');
    u.searchParams.set('prompt', 'consent select_account');
    u.searchParams.set('state', expectedState);
    return u.toString();
  })();

  const width = 540;
  const height = 660;
  const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
  const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));
  const popup = window.open(
    authUrl,
    'mes_agendas_cloud_oauth2',
    `popup=yes,width=${width},height=${height},left=${left},top=${top}`
  );

  if (!popup) {
    throw new StorageEngineError(
      'La fenêtre popup OAuth2 a été bloquée par le navigateur. Autorisez les popups pour ce site.',
      'CLOUD_OAUTH_POPUP_BLOCKED'
    );
  }

  return new Promise<{ accessToken: string; expiresInSeconds: number }>((resolve, reject) => {
    let settled = false;
    const timeoutId = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      try {
        popup.close();
      } catch {
        // ignore
      }
      reject(new StorageEngineError('Délai d\'authentification OAuth2 dépassé.', 'CLOUD_OAUTH_TIMEOUT'));
    }, 180_000);

    const pollId = setInterval(() => {
      if (settled) return;
      if (popup.closed) {
        settled = true;
        cleanup();
        reject(new StorageEngineError('Fenêtre d\'authentification OAuth2 fermée avant validation.', 'CLOUD_OAUTH_CANCELLED'));
        return;
      }
      try {
        if (popup.location && popup.location.origin === window.location.origin) {
          const rawHash = popup.location.hash.startsWith('#')
            ? popup.location.hash.slice(1)
            : popup.location.search.slice(1);
          if (!rawHash) return;
          const params = new URLSearchParams(rawHash);
          const err = params.get('error');
          const token = params.get('access_token');
          const returnedState = params.get('state');
          if (!err && !token) return;

          settled = true;
          cleanup();
          try {
            popup.close();
          } catch {
            // ignore
          }
          if (err) {
            reject(new StorageEngineError(`Autorisation Cloud refusée (${err}).`, 'CLOUD_OAUTH_DENIED'));
            return;
          }
          if (returnedState !== expectedState || !token) {
            reject(new StorageEngineError('Réponse OAuth2 invalide (état ou jeton incorrect).', 'CLOUD_OAUTH_INVALID_STATE'));
            return;
          }
          const expiresIn = Number(params.get('expires_in')) || 3600;
          resolve({ accessToken: token, expiresInSeconds: expiresIn });
        }
      } catch {
        // Cross-origin tant que l'utilisateur est sur accounts.google.com / login.microsoftonline.com
      }
    }, 250);

      function cleanup() {
        clearTimeout(timeoutId);
        clearInterval(pollId);
      }
    });
  });
}
