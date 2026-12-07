/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Gestionnaire de sessions individuelles Google Drive (API REST v3 + OAuth 2.0 PKCE / Jeton)
 * avec cloisonnement strict par utilisateur / profil local (chiffrement AES-GCM 256 bits dans IndexedDB,
 * purge immédiate en mémoire vive lors des changements de profil ou déconnexions, et support PC/Mac & Smartphone).
 */

import {
  bytesToBase64,
  base64ToBytes,
  fetchWithNetworkGuard,
  StandaloneIdbStore,
  toExactArrayBuffer,
} from './idbAndConnectionHelpers';
import { StorageEngineError } from './storageTypesAndSession';

function isBrowserCurrentlyOnline(): boolean {
  try {
    return typeof navigator === 'undefined' || navigator.onLine !== false;
  } catch {
    return true;
  }
}

export const DEFAULT_PERSONAL_GDRIVE_FOLDER = 'Mes-agendas_autonomes';
export const GOOGLE_DRIVE_OAUTH_SCOPE = 'https://www.googleapis.com/auth/drive';

const GDRIVE_AES_KEY_PREFIX = 'gdrive_aes_key_v1:';
const GDRIVE_TOKEN_ENC_PREFIX = 'gdrive_token_enc_v1:';
const GDRIVE_SESSION_META_PREFIX = 'gdrive_session_meta_v1:';
const GDRIVE_ACTIVE_PROFILE_KEY = 'gdrive_active_profile_v1';
const GDRIVE_PENDING_OAUTH_STATE_KEY = 'gdrive_pending_oauth_state_v1';

export interface GoogleDriveAccountIdentity {
  email: string;
  displayName: string;
  googleUserId: string;
}

export interface GoogleDriveProfileSessionMeta {
  profileId: string;
  ownerAccountKey: string;
  accountEmail: string;
  accountDisplayName: string;
  googleUserId: string;
  clientId?: string;
  rootFolderName: string;
  cachedRootFolderId: string | null;
  connectedAt: string;
  lastSyncedAt: string | null;
  tokenExpiresAt: number | null;
  authRenewalRequired: boolean;
  lastAuthError: string | null;
}

export interface StoredGoogleDriveTokenPayload {
  accessToken: string;
  refreshToken?: string;
  tokenExpiresAt?: number;
  savedAtIso: string;
}

export interface GoogleDriveOAuthFlowResult {
  accessToken: string;
  expiresInSec: number;
  tokenExpiresAt: number;
  scope?: string;
}

export function sanitizeStorageProfileId(raw?: string | null): string {
  const cleaned = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_.-]/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return cleaned || 'default';
}

export function normalizeGoogleAccountOwnerKey(
  identity: Partial<GoogleDriveAccountIdentity>
): string {
  const uid = String(identity.googleUserId ?? '').trim().toLowerCase();
  const email = String(identity.email ?? '').trim().toLowerCase();
  if (uid && email) return `${uid}|${email}`;
  return email || uid || '';
}

/**
 * Garantit qu'un second utilisateur Google Drive ne réutilise jamais l'espace 'default'
 * déjà revendiqué par un premier compte Google Drive distinct.
 */
export function deriveIsolatedProfileIdForAccount(params: {
  requestedProfileId?: string | null;
  currentProfileId: string;
  currentProfileOwnerKey: string | null;
  incomingIdentity: GoogleDriveAccountIdentity;
}): string {
  const explicitRequested = String(params.requestedProfileId ?? '').trim();
  if (explicitRequested && sanitizeStorageProfileId(explicitRequested) !== 'default') {
    return sanitizeStorageProfileId(explicitRequested);
  }

  const incomingKey = normalizeGoogleAccountOwnerKey(params.incomingIdentity);
  const currentId = sanitizeStorageProfileId(params.currentProfileId);

  if (!params.currentProfileOwnerKey || params.currentProfileOwnerKey === incomingKey) {
    return currentId;
  }

  const baseSlug = sanitizeStorageProfileId(
    params.incomingIdentity.email || params.incomingIdentity.googleUserId || 'compte'
  );
  return sanitizeStorageProfileId(`acct_${baseSlug}`);
}

export function getConfiguredGoogleDriveClientId(): string {
  try {
    const envObj = (import.meta as unknown as { env?: Record<string, unknown> })?.env;
    const raw = envObj?.VITE_GOOGLE_DRIVE_CLIENT_ID;
    return typeof raw === 'string' ? raw.trim() : '';
  } catch {
    return '';
  }
}

function toBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

/**
 * Génère une paire PKCE (RFC 7636 S256) 100 % locale via Web Crypto API.
 */
export async function createOAuthPkcePair(): Promise<{
  codeVerifier: string;
  codeChallenge: string;
}> {
  const randomBytes = crypto.getRandomValues(new Uint8Array(32));
  const codeVerifier = toBase64Url(randomBytes);
  const encoded = new TextEncoder().encode(codeVerifier);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', toExactArrayBuffer(encoded)));
  const codeChallenge = toBase64Url(digest);
  return { codeVerifier, codeChallenge };
}

/**
 * Interroge l'API Google Drive v3 `/about` pour identifier le compte personnel lié
 * et valider immédiatement le jeton OAuth 2.0.
 */
export async function fetchGoogleDriveAccountIdentity(
  accessToken: string
): Promise<GoogleDriveAccountIdentity> {
  const cleanToken = String(accessToken ?? '').trim();
  if (!cleanToken) {
    throw new StorageEngineError('Jeton OAuth2 Google Drive manquant.', 'CLOUD_TOKEN_MISSING');
  }

  const aboutUrl =
    'https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress,permissionId)';
  const resp = await fetchWithNetworkGuard(aboutUrl, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${cleanToken}`,
    },
  });

  if (resp.status === 401 || resp.status === 403) {
    let detail = '';
    try {
      const errText = await resp.text();
      if (errText) {
        detail = errText.slice(0, 180);
      }
    } catch {
      // Ignorer
    }
    throw new StorageEngineError(
      `Jeton Google Drive refusé ou expiré (HTTP ${resp.status}${detail ? ` : ${detail}` : ''}).`,
      'CLOUD_AUTH_EXPIRED',
      { statusCode: resp.status }
    );
  }

  if (!resp.ok) {
    throw new StorageEngineError(
      `Impossible de vérifier le compte Google Drive (HTTP ${resp.status}).`,
      'GDRIVE_ABOUT_FAILED',
      { statusCode: resp.status }
    );
  }

  let parsed: {
    user?: {
      displayName?: string;
      emailAddress?: string;
      permissionId?: string;
    };
  } = {};
  try {
    parsed = (await resp.json()) as typeof parsed;
  } catch {
    parsed = {};
  }

  const email = String(parsed.user?.emailAddress ?? '').trim();
  const displayName = String(parsed.user?.displayName ?? '').trim();
  const googleUserId = String(parsed.user?.permissionId ?? '').trim();

  return {
    email: email || 'compte-personnel@drive.local',
    displayName: displayName || email || 'Compte Google Drive personnel',
    googleUserId: googleUserId || email || 'gdrive_user',
  };
}

/**
 * Révoque en mode best-effort le jeton OAuth2 auprès de Google lorsque le réseau est disponible.
 */
export async function revokeGoogleDriveTokenBestEffort(accessToken: string | null | undefined): Promise<boolean> {
  const cleanToken = String(accessToken ?? '').trim();
  if (!cleanToken || !isBrowserCurrentlyOnline()) return false;
  try {
    const body = new URLSearchParams({ token: cleanToken }).toString();
    const resp = await fetchWithNetworkGuard(
      'https://oauth2.googleapis.com/revoke',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body,
      },
      6_000
    );
    return resp.ok;
  } catch {
    return false;
  }
}

function parseOAuthParamsFromHashOrSearch(rawHash: string, rawSearch: string): Record<string, string> {
  const out: Record<string, string> = {};
  const cleanHash = rawHash.startsWith('#') ? rawHash.slice(1) : rawHash;
  const cleanSearch = rawSearch.startsWith('?') ? rawSearch.slice(1) : rawSearch;
  for (const source of [cleanHash, cleanSearch]) {
    if (!source) continue;
    const params = new URLSearchParams(source);
    params.forEach((value, key) => {
      if (!(key in out)) {
        out[key] = value;
      }
    });
  }
  return out;
}

function isLikelyMobileViewportOrBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = String(navigator.userAgent ?? '');
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
}

function isRunningInsideIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export interface SilentGoogleDriveRefreshParams {
  clientId?: string;
  loginHintEmail?: string;
  timeoutMs?: number;
}

type SilentGoogleDriveRefreshHandler = (
  params: SilentGoogleDriveRefreshParams
) => Promise<GoogleDriveOAuthFlowResult | null>;

const SILENT_OAUTH_DEFAULT_TIMEOUT_MS = 4500;
const SILENT_OAUTH_FAILURE_COOLDOWN_MS = 60_000;

let silentRefreshOverrideForTests: SilentGoogleDriveRefreshHandler | null = null;
const inFlightSilentRefreshByKey = new Map<string, Promise<GoogleDriveOAuthFlowResult | null>>();
const lastFailedSilentRefreshAtByKey = new Map<string, number>();

export function setSilentGoogleDriveRefreshOverrideForTests(
  handler: SilentGoogleDriveRefreshHandler | null
): void {
  silentRefreshOverrideForTests = handler;
  inFlightSilentRefreshByKey.clear();
  lastFailedSilentRefreshAtByKey.clear();
}

export function resetSilentGoogleDriveRefreshCooldown(): void {
  lastFailedSilentRefreshAtByKey.clear();
}

/**
 * Si la page s'ouvre à l'intérieur de l'iframe invisible de renouvellement silencieux OAuth2
 * (`state=gdrive_silent_...`), relaie immédiatement la réponse (`access_token` ou `error`)
 * à la fenêtre parente sans démarrer une seconde instance complète de l'application.
 */
export function relaySilentOAuthIframeCallbackIfPresent(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (!window.parent || window.parent === window) return false;
    const paramsMap = parseOAuthParamsFromHashOrSearch(
      window.location.hash || '',
      window.location.search || ''
    );
    if (!paramsMap.state || !paramsMap.state.startsWith('gdrive_silent_')) {
      return false;
    }
    if (!paramsMap.access_token && !paramsMap.error) {
      return false;
    }
    window.parent.postMessage(paramsMap, window.location.origin);
    return true;
  } catch {
    return false;
  }
}

// Relais immédiat dès le chargement du module si nous sommes dans l'iframe de renouvellement silencieux
relaySilentOAuthIframeCallbackIfPresent();

export function buildGoogleDriveOAuthUrlParams(params: {
  clientId: string;
  redirectUri: string;
  oauthState: string;
  loginHintEmail?: string;
  mode: 'interactive' | 'reconnect' | 'silent';
}): URLSearchParams {
  const cleanHint =
    params.loginHintEmail && params.loginHintEmail.includes('@')
      ? params.loginHintEmail.trim()
      : '';
  const authParams = new URLSearchParams({
    client_id: params.clientId.trim(),
    redirect_uri: params.redirectUri,
    response_type: 'token',
    scope: GOOGLE_DRIVE_OAUTH_SCOPE,
    include_granted_scopes: 'true',
    state: params.oauthState,
  });
  if (params.mode === 'silent') {
    authParams.set('prompt', 'none');
  } else if (params.mode === 'interactive' || !cleanHint) {
    authParams.set('prompt', 'select_account');
  }
  if (cleanHint) {
    authParams.set('login_hint', cleanHint);
  }
  return authParams;
}

/**
 * Tente de renouveler silencieusement en arrière-plan le jeton d'accès OAuth 2.0 Google Drive
 * (`prompt=none` + `login_hint`) via une iframe invisible éphémère, sans aucune interruption visuelle.
 * Retourne `null` proprement si le navigateur bloque les cookies tiers ou si Google exige une interaction.
 */
export async function trySilentGoogleDriveOAuthRefresh(
  params: SilentGoogleDriveRefreshParams
): Promise<GoogleDriveOAuthFlowResult | null> {
  if (!isBrowserCurrentlyOnline()) {
    return null;
  }

  if (silentRefreshOverrideForTests) {
    const key = `${params.clientId || 'default'}|${(params.loginHintEmail || '').trim().toLowerCase()}`;
    const existing = inFlightSilentRefreshByKey.get(key);
    if (existing) return existing;
    const task = silentRefreshOverrideForTests(params)
      .catch(() => null)
      .finally(() => {
        inFlightSilentRefreshByKey.delete(key);
      });
    inFlightSilentRefreshByKey.set(key, task);
    return task;
  }

  if (typeof window === 'undefined' || typeof document === 'undefined' || !document.body) {
    return null;
  }
  try {
    const proto = String(window.location?.protocol || '');
    if (proto !== 'http:' && proto !== 'https:') {
      return null;
    }
  } catch {
    return null;
  }

  const clientId = String(params.clientId ?? '').trim() || getConfiguredGoogleDriveClientId();
  if (!clientId) {
    return null;
  }

  const cleanHint =
    params.loginHintEmail && params.loginHintEmail.includes('@')
      ? params.loginHintEmail.trim()
      : '';
  const dedupeKey = `${clientId}|${cleanHint.toLowerCase()}`;

  const inFlight = inFlightSilentRefreshByKey.get(dedupeKey);
  if (inFlight) {
    return inFlight;
  }

  const lastFailedAt = lastFailedSilentRefreshAtByKey.get(dedupeKey) ?? 0;
  if (lastFailedAt > 0 && Date.now() - lastFailedAt < SILENT_OAUTH_FAILURE_COOLDOWN_MS) {
    return null;
  }

  const timeoutMs =
    typeof params.timeoutMs === 'number' && params.timeoutMs >= 500
      ? Math.trunc(params.timeoutMs)
      : SILENT_OAUTH_DEFAULT_TIMEOUT_MS;

  const refreshTask = new Promise<GoogleDriveOAuthFlowResult | null>((resolve) => {
    const stateBytes = crypto.getRandomValues(new Uint8Array(18));
    const oauthState = `gdrive_silent_${toBase64Url(stateBytes)}`;
    const redirectUri = `${window.location.origin}${window.location.pathname}`;
    const authParams = buildGoogleDriveOAuthUrlParams({
      clientId,
      redirectUri,
      oauthState,
      loginHintEmail: cleanHint || undefined,
      mode: 'silent',
    });
    const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${authParams.toString()}`;

    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.tabIndex = -1;
    iframe.style.display = 'none';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';

    let settled = false;
    const finish = (result: GoogleDriveOAuthFlowResult | null): void => {
      if (settled) return;
      settled = true;
      window.removeEventListener('message', onMessage);
      clearInterval(pollTimer);
      clearTimeout(timeoutTimer);
      try {
        iframe.src = 'about:blank';
        iframe.remove();
      } catch {
        // Ignorer
      }
      if (result?.accessToken) {
        lastFailedSilentRefreshAtByKey.delete(dedupeKey);
      } else {
        lastFailedSilentRefreshAtByKey.set(dedupeKey, Date.now());
      }
      resolve(result);
    };

    const evaluateOAuthParams = (oauthParams: Record<string, string>): boolean => {
      if (oauthParams.state !== oauthState) return false;
      if (oauthParams.error) {
        finish(null);
        return true;
      }
      if (oauthParams.access_token) {
        const expiresInSec = Math.max(60, Number(oauthParams.expires_in || 3600) || 3600);
        finish({
          accessToken: oauthParams.access_token.trim(),
          expiresInSec,
          tokenExpiresAt: Date.now() + expiresInSec * 1000,
          scope: oauthParams.scope,
        });
        return true;
      }
      return false;
    };

    const onMessage = (ev: MessageEvent): void => {
      if (settled || ev.origin !== window.location.origin) return;
      const data = ev.data as Record<string, unknown> | null;
      if (!data || typeof data !== 'object') return;
      const candidate: Record<string, string> = {};
      for (const [k, v] of Object.entries(data)) {
        if (typeof v === 'string') candidate[k] = v;
      }
      evaluateOAuthParams(candidate);
    };

    window.addEventListener('message', onMessage);

    const pollTimer = setInterval(() => {
      if (settled) return;
      try {
        const cw = iframe.contentWindow;
        if (cw && cw.location && cw.location.origin === window.location.origin) {
          const paramsMap = parseOAuthParamsFromHashOrSearch(
            cw.location.hash || '',
            cw.location.search || ''
          );
          evaluateOAuthParams(paramsMap);
        }
      } catch {
        // Cross-origin tant que Google traite la requête : attendu
      }
    }, 150);

    const timeoutTimer = setTimeout(() => {
      finish(null);
    }, timeoutMs);

    try {
      iframe.src = authUrl;
      document.body.appendChild(iframe);
    } catch {
      finish(null);
    }
  }).finally(() => {
    inFlightSilentRefreshByKey.delete(dedupeKey);
  });

  inFlightSilentRefreshByKey.set(dedupeKey, refreshTask);
  return refreshTask;
}

/**
 * Lance le flux OAuth 2.0 Google Drive côté client (popup sur PC/Mac ou en iframe,
 * avec repli redirection top-frame sur navigateur mobile autonome si la popup est bloquée).
 */
export async function openGoogleDriveOAuthFlow(params: {
  clientId: string;
  loginHintEmail?: string;
  isReconnect?: boolean;
  forceAccountSelection?: boolean;
  profileId?: string;
  rootFolderName?: string;
  idb?: StandaloneIdbStore;
}): Promise<GoogleDriveOAuthFlowResult> {
  if (typeof window === 'undefined') {
    throw new StorageEngineError(
      'Flux interactif OAuth2 indisponible hors navigateur.',
      'OAUTH_UNSUPPORTED_ENV'
    );
  }
  const clientId = String(params.clientId ?? '').trim() || getConfiguredGoogleDriveClientId();
  if (!clientId) {
    throw new StorageEngineError(
      'Identifiant client OAuth 2.0 Google (Client ID) requis pour ouvrir l\'authentification interactive, ou saisissez directement un jeton d\'accès OAuth2.',
      'OAUTH_CLIENT_ID_MISSING'
    );
  }
  if (!isBrowserCurrentlyOnline()) {
    throw new StorageEngineError(
      'Connexion Internet indisponible : impossible de contacter Google OAuth 2.0 hors ligne.',
      'NETWORK_OFFLINE'
    );
  }

  const stateBytes = crypto.getRandomValues(new Uint8Array(18));
  const oauthState = `gdrive_${toBase64Url(stateBytes)}`;
  const redirectUri = `${window.location.origin}${window.location.pathname}`;

  if (params.idb) {
    await params.idb.putKeyVal(
      GDRIVE_PENDING_OAUTH_STATE_KEY,
      JSON.stringify({
        state: oauthState,
        clientId,
        profileId: sanitizeStorageProfileId(params.profileId),
        rootFolderName: String(params.rootFolderName || DEFAULT_PERSONAL_GDRIVE_FOLDER).trim(),
        createdAtMs: Date.now(),
      })
    );
  }

  const useReconnectMode = Boolean(
    params.isReconnect &&
      params.loginHintEmail &&
      params.loginHintEmail.includes('@') &&
      !params.forceAccountSelection
  );
  const authParams = buildGoogleDriveOAuthUrlParams({
    clientId,
    redirectUri,
    oauthState,
    loginHintEmail: params.loginHintEmail,
    mode: useReconnectMode ? 'reconnect' : 'interactive',
  });

  const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${authParams.toString()}`;
  const popupFeatures = 'width=540,height=680,menubar=no,toolbar=no,status=no,resizable=yes,scrollbars=yes';
  const popup = window.open(authUrl, 'MesAgendasGoogleDriveOAuth', popupFeatures);

  if (!popup) {
    if (isLikelyMobileViewportOrBrowser() && !isRunningInsideIframe()) {
      window.location.assign(authUrl);
      throw new StorageEngineError(
        'Redirection vers la page d\'authentification Google Drive en cours…',
        'OAUTH_REDIRECT_IN_PROGRESS'
      );
    }
    throw new StorageEngineError(
      'La fenêtre d\'authentification Google Drive a été bloquée par le navigateur. Autorisez les fenêtres surgissantes ou collez un jeton d\'accès OAuth2.',
      'OAUTH_POPUP_BLOCKED'
    );
  }

  return new Promise<GoogleDriveOAuthFlowResult>((resolve, reject) => {
    let settled = false;
    const cleanup = (): void => {
      window.removeEventListener('message', onMessage);
      clearInterval(pollTimer);
      clearTimeout(timeoutTimer);
    };

    const completeWithParams = (oauthParams: Record<string, string>): boolean => {
      if (oauthParams.state !== oauthState) return false;
      if (oauthParams.error) {
        settled = true;
        cleanup();
        try {
          popup.close();
        } catch {
          // Ignorer
        }
        reject(
          new StorageEngineError(
            `Authentification Google Drive annulée ou refusée (${oauthParams.error}).`,
            'OAUTH_ACCESS_DENIED'
          )
        );
        return true;
      }
      if (oauthParams.access_token) {
        settled = true;
        cleanup();
        try {
          popup.close();
        } catch {
          // Ignorer
        }
        resetSilentGoogleDriveRefreshCooldown();
        const expiresInSec = Math.max(60, Number(oauthParams.expires_in || 3600) || 3600);
        resolve({
          accessToken: oauthParams.access_token.trim(),
          expiresInSec,
          tokenExpiresAt: Date.now() + expiresInSec * 1000,
          scope: oauthParams.scope,
        });
        return true;
      }
      return false;
    };

    const onMessage = (ev: MessageEvent): void => {
      if (settled || ev.origin !== window.location.origin) return;
      const data = ev.data as Record<string, unknown> | null;
      if (!data || typeof data !== 'object') return;
      const candidate: Record<string, string> = {};
      for (const [k, v] of Object.entries(data)) {
        if (typeof v === 'string') candidate[k] = v;
      }
      completeWithParams(candidate);
    };

    window.addEventListener('message', onMessage);

    const pollTimer = setInterval(() => {
      if (settled) return;
      try {
        if (popup.closed) {
          settled = true;
          cleanup();
          reject(
            new StorageEngineError(
              'Fenêtre d\'authentification Google Drive refermée avant validation.',
              'OAUTH_POPUP_CLOSED'
            )
          );
          return;
        }
        if (popup.location && popup.location.origin === window.location.origin) {
          const paramsMap = parseOAuthParamsFromHashOrSearch(
            popup.location.hash || '',
            popup.location.search || ''
          );
          completeWithParams(paramsMap);
        }
      } catch {
        // Cross-origin tant que l'utilisateur est sur accounts.google.com : attendu
      }
    }, 350);

    const timeoutTimer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      try {
        popup.close();
      } catch {
        // Ignorer
      }
      reject(
        new StorageEngineError(
          'Délai d\'authentification Google Drive dépassé (3 minutes).',
          'OAUTH_TIMEOUT'
        )
      );
    }, 180_000);
  });
}

/**
 * Détecte et consomme un retour OAuth 2.0 Google Drive dans le fragment d'URL (retour mobile
 * ou fenêtre popup ramenée sur l'origine de l'application), puis nettoie immédiatement l'URL.
 */
export async function consumePendingGoogleDriveOAuthRedirect(
  idb: StandaloneIdbStore
): Promise<{
  accessToken: string;
  tokenExpiresAt: number;
  clientId?: string;
  profileId: string;
  rootFolderName: string;
} | null> {
  if (typeof window === 'undefined') return null;
  if (relaySilentOAuthIframeCallbackIfPresent()) {
    return null;
  }
  const paramsMap = parseOAuthParamsFromHashOrSearch(
    window.location.hash || '',
    window.location.search || ''
  );
  if (!paramsMap.state || !paramsMap.state.startsWith('gdrive_')) {
    return null;
  }

  // Si nous sommes dans la popup ouverte par la fenêtre principale, relayer par postMessage (succès ou erreur)
  try {
    if (window.opener && window.opener !== window && (paramsMap.access_token || paramsMap.error)) {
      window.opener.postMessage(paramsMap, window.location.origin);
      window.close();
      return null;
    }
  } catch {
    // Continuer en traitement local
  }

  if (!paramsMap.access_token) {
    return null;
  }

  const rawPending = await idb.getKeyVal(GDRIVE_PENDING_OAUTH_STATE_KEY);
  await idb.deleteKeyVal(GDRIVE_PENDING_OAUTH_STATE_KEY);

  // Nettoyer immédiatement le jeton de la barre d'adresse du navigateur
  try {
    window.history.replaceState(null, document.title, window.location.pathname);
  } catch {
    // Ignorer
  }

  if (!rawPending) return null;
  try {
    const pending = JSON.parse(rawPending) as {
      state?: string;
      clientId?: string;
      profileId?: string;
      rootFolderName?: string;
      createdAtMs?: number;
    };
    if (pending.state !== paramsMap.state) return null;
    if (typeof pending.createdAtMs === 'number' && Date.now() - pending.createdAtMs > 15 * 60_000) {
      return null;
    }
    const expiresInSec = Math.max(60, Number(paramsMap.expires_in || 3600) || 3600);
    return {
      accessToken: paramsMap.access_token.trim(),
      tokenExpiresAt: Date.now() + expiresInSec * 1000,
      clientId: pending.clientId,
      profileId: sanitizeStorageProfileId(pending.profileId),
      rootFolderName: String(pending.rootFolderName || DEFAULT_PERSONAL_GDRIVE_FOLDER).trim(),
    };
  } catch {
    return null;
  }
}

/**
 * Gestionnaire central des sessions et jetons chiffrés Google Drive par profil utilisateur.
 */
export class GoogleDriveSessionManager {
  private readonly idb: StandaloneIdbStore;
  private readonly inMemoryTokensByProfile = new Map<string, StoredGoogleDriveTokenPayload>();

  constructor(idb: StandaloneIdbStore) {
    this.idb = idb;
  }

  private getAesKeyId(profileId: string): string {
    return `${GDRIVE_AES_KEY_PREFIX}${sanitizeStorageProfileId(profileId)}`;
  }

  private getEncryptedTokenKeyId(profileId: string): string {
    return `${GDRIVE_TOKEN_ENC_PREFIX}${sanitizeStorageProfileId(profileId)}`;
  }

  private getSessionMetaKeyId(profileId: string): string {
    return `${GDRIVE_SESSION_META_PREFIX}${sanitizeStorageProfileId(profileId)}`;
  }

  async getActiveProfileId(): Promise<string> {
    const stored = await this.idb.getKeyVal(GDRIVE_ACTIVE_PROFILE_KEY);
    return sanitizeStorageProfileId(stored);
  }

  async setActiveProfileId(profileId: string): Promise<string> {
    const clean = sanitizeStorageProfileId(profileId);
    await this.idb.putKeyVal(GDRIVE_ACTIVE_PROFILE_KEY, clean);
    return clean;
  }

  /**
   * Purge immédiatement tous les jetons en mémoire vive (ou ceux d'un profil précis).
   */
  purgeInMemoryCredentials(profileId?: string): void {
    if (profileId) {
      this.inMemoryTokensByProfile.delete(sanitizeStorageProfileId(profileId));
      return;
    }
    this.inMemoryTokensByProfile.clear();
  }

  getInMemoryTokenSnapshot(profileId: string): StoredGoogleDriveTokenPayload | null {
    const found = this.inMemoryTokensByProfile.get(sanitizeStorageProfileId(profileId));
    return found ? { ...found } : null;
  }

  private async getOrCreateProfileAesKey(profileId: string, create: boolean): Promise<CryptoKey | null> {
    const keyId = this.getAesKeyId(profileId);
    const existing = await this.idb.getCryptoKey(keyId);
    if (existing) return existing;
    if (!create) return null;
    const generated = await crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
    await this.idb.putCryptoKey(keyId, generated);
    return generated;
  }

  async saveEncryptedTokenForProfile(
    profileId: string,
    tokenPayload: Omit<StoredGoogleDriveTokenPayload, 'savedAtIso'>
  ): Promise<void> {
    const cleanProfile = sanitizeStorageProfileId(profileId);
    const fullPayload: StoredGoogleDriveTokenPayload = {
      accessToken: String(tokenPayload.accessToken ?? '').trim(),
      refreshToken: tokenPayload.refreshToken ? String(tokenPayload.refreshToken).trim() : undefined,
      tokenExpiresAt: tokenPayload.tokenExpiresAt,
      savedAtIso: new Date().toISOString(),
    };
    this.inMemoryTokensByProfile.set(cleanProfile, { ...fullPayload });

    const key = await this.getOrCreateProfileAesKey(cleanProfile, true);
    if (!key) return;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const plaintext = new TextEncoder().encode(JSON.stringify(fullPayload));
    const cipherBuf = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: toExactArrayBuffer(iv) },
      key,
      toExactArrayBuffer(plaintext)
    );
    const record = JSON.stringify({
      v: 1,
      iv: bytesToBase64(iv),
      ct: bytesToBase64(new Uint8Array(cipherBuf)),
    });
    await this.idb.putKeyVal(this.getEncryptedTokenKeyId(cleanProfile), record);
  }

  async loadEncryptedTokenForProfile(profileId: string): Promise<StoredGoogleDriveTokenPayload | null> {
    const cleanProfile = sanitizeStorageProfileId(profileId);
    const inRam = this.inMemoryTokensByProfile.get(cleanProfile);
    if (inRam?.accessToken) {
      return { ...inRam };
    }

    const rawRecord = await this.idb.getKeyVal(this.getEncryptedTokenKeyId(cleanProfile));
    if (!rawRecord) return null;
    const key = await this.getOrCreateProfileAesKey(cleanProfile, false);
    if (!key) return null;

    try {
      const parsed = JSON.parse(rawRecord) as { iv?: string; ct?: string };
      if (!parsed.iv || !parsed.ct) return null;
      const iv = base64ToBytes(parsed.iv);
      const ct = base64ToBytes(parsed.ct);
      const plainBuf = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: toExactArrayBuffer(iv) },
        key,
        toExactArrayBuffer(ct)
      );
      const payload = JSON.parse(
        new TextDecoder().decode(new Uint8Array(plainBuf))
      ) as StoredGoogleDriveTokenPayload;
      if (!payload || typeof payload.accessToken !== 'string' || !payload.accessToken.trim()) {
        return null;
      }
      this.inMemoryTokensByProfile.set(cleanProfile, { ...payload });
      return { ...payload };
    } catch {
      return null;
    }
  }

  async getProfileSessionMeta(profileId: string): Promise<GoogleDriveProfileSessionMeta | null> {
    const cleanProfile = sanitizeStorageProfileId(profileId);
    const raw = await this.idb.getKeyVal(this.getSessionMetaKeyId(cleanProfile));
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as GoogleDriveProfileSessionMeta;
      if (!parsed || typeof parsed !== 'object') return null;
      return {
        ...parsed,
        profileId: cleanProfile,
      };
    } catch {
      return null;
    }
  }

  async putProfileSessionMeta(meta: GoogleDriveProfileSessionMeta): Promise<void> {
    const cleanProfile = sanitizeStorageProfileId(meta.profileId);
    const normalized: GoogleDriveProfileSessionMeta = {
      ...meta,
      profileId: cleanProfile,
    };
    await this.idb.putKeyVal(this.getSessionMetaKeyId(cleanProfile), JSON.stringify(normalized));
  }

  async updateProfileSyncMetadata(
    profileId: string,
    patch: Partial<
      Pick<
        GoogleDriveProfileSessionMeta,
        | 'cachedRootFolderId'
        | 'lastSyncedAt'
        | 'tokenExpiresAt'
        | 'authRenewalRequired'
        | 'lastAuthError'
        | 'rootFolderName'
      >
    >
  ): Promise<GoogleDriveProfileSessionMeta | null> {
    const existing = await this.getProfileSessionMeta(profileId);
    if (!existing) return null;
    const updated: GoogleDriveProfileSessionMeta = {
      ...existing,
      ...patch,
    };
    await this.putProfileSessionMeta(updated);
    return updated;
  }

  /**
   * Supprime localement et en mémoire vive tous les jetons et métadonnées de session OAuth
   * d'un profil donné, sans toucher aux agendas locaux ni aux autres profils.
   */
  async clearProfileSessionAndTokens(profileId: string): Promise<void> {
    const cleanProfile = sanitizeStorageProfileId(profileId);
    this.purgeInMemoryCredentials(cleanProfile);
    await this.idb.deleteKeyVal(this.getEncryptedTokenKeyId(cleanProfile));
    await this.idb.deleteCryptoKey(this.getAesKeyId(cleanProfile));
    await this.idb.deleteKeyVal(this.getSessionMetaKeyId(cleanProfile));
  }

  async listKnownProfiles(): Promise<GoogleDriveProfileSessionMeta[]> {
    const rows = await this.idb.listKeyValsByPrefix(GDRIVE_SESSION_META_PREFIX);
    const out: GoogleDriveProfileSessionMeta[] = [];
    for (const row of rows) {
      try {
        const parsed = JSON.parse(row.value) as GoogleDriveProfileSessionMeta;
        if (parsed && typeof parsed.profileId === 'string') {
          out.push(parsed);
        }
      } catch {
        // Ignorer
      }
    }
    return out.sort((a, b) => a.profileId.localeCompare(b.profileId));
  }
}
