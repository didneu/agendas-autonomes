/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Gestionnaire de sessions Microsoft OneDrive 100 % navigateur (Microsoft Identity Platform v2.0,
 * Authorization Code + PKCE S256 pour Single-Page Application sans client_secret ni serveur intermédiaire),
 * compatible avec les comptes personnels (@outlook.com/@hotmail.com/@live.com) et Microsoft 365 / Entra ID,
 * avec chiffrement AES-GCM 256 bits cloisonné dans IndexedDB et rafraîchissement silencieux par refresh_token glissant.
 */

import {
  base64ToBytes,
  bytesToBase64,
  fetchWithNetworkGuard,
  StandaloneIdbStore,
  toExactArrayBuffer,
} from './idbAndConnectionHelpers.ts';
import { sanitizeStorageProfileId } from './googleDriveAccountSession.ts';
import {
  StorageEngineError,
  type CloudProviderKind,
  type OneDriveResolvedRootTarget,
} from './storageTypesAndSession.ts';

function isBrowserCurrentlyOnline(): boolean {
  try {
    return typeof navigator === 'undefined' || navigator.onLine !== false;
  } catch {
    return true;
  }
}

export const DEFAULT_PERSONAL_ONEDRIVE_FOLDER = 'Mes-agendas_autonomes';
export const ONEDRIVE_OAUTH_AUTHORIZE_URL =
  'https://login.microsoftonline.com/common/oauth2/v2.0/authorize';
export const ONEDRIVE_OAUTH_TOKEN_URL =
  'https://login.microsoftonline.com/common/oauth2/v2.0/token';
export const ONEDRIVE_OAUTH_SCOPE =
  'openid profile email User.Read offline_access Files.ReadWrite.All';

export const ONEDRIVE_AES_KEY_PREFIX = 'onedrive_aes_key_v1:';
export const ONEDRIVE_TOKEN_ENC_PREFIX = 'onedrive_token_enc_v1:';
export const ONEDRIVE_SESSION_META_PREFIX = 'onedrive_session_meta_v1:';
export const ONEDRIVE_ACTIVE_PROFILE_KEY = 'onedrive_active_profile_v1';
export const ONEDRIVE_PENDING_OAUTH_STATE_KEY = 'onedrive_pending_oauth_state_v1';
export const ACTIVE_CLOUD_PROVIDER_KEY = 'cloud_active_provider_v1';

export interface OneDriveAccountIdentity {
  email: string;
  displayName: string;
  oneDriveUserId: string;
  driveId?: string;
  driveType?: string;
}

export interface OneDriveProfileSessionMeta {
  profileId: string;
  ownerAccountKey: string;
  accountEmail: string;
  accountDisplayName: string;
  oneDriveUserId: string;
  clientId?: string;
  rootFolderName: string;
  cachedRootTarget: OneDriveResolvedRootTarget | null;
  connectedAt: string;
  lastSyncedAt: string | null;
  tokenExpiresAt: number | null;
  hasRefreshToken: boolean;
  authRenewalRequired: boolean;
  lastAuthError: string | null;
}

export interface StoredOneDriveTokenPayload {
  accessToken: string;
  refreshToken?: string;
  tokenExpiresAt?: number;
  savedAtIso: string;
}

export interface OneDriveOAuthFlowResult {
  accessToken: string;
  refreshToken?: string;
  expiresInSec: number;
  tokenExpiresAt: number;
  scope?: string;
}

export function normalizeOneDriveAccountOwnerKey(
  identity: Partial<OneDriveAccountIdentity>
): string {
  const uid = String(identity.oneDriveUserId ?? '').trim().toLowerCase();
  const email = String(identity.email ?? '').trim().toLowerCase();
  if (uid && email) return `${uid}|${email}`;
  return email || uid || '';
}

/**
 * Garantit l'isolation automatique des profils lorsqu'un second compte Microsoft distinct
 * se connecte sur le même navigateur (sans jamais écraser le profil 'default' du premier compte).
 */
export function deriveIsolatedOneDriveProfileIdForAccount(params: {
  requestedProfileId?: string | null;
  currentProfileId: string;
  currentProfileOwnerKey: string | null;
  incomingIdentity: OneDriveAccountIdentity;
}): string {
  const explicitRequested = String(params.requestedProfileId ?? '').trim();
  if (explicitRequested && sanitizeStorageProfileId(explicitRequested) !== 'default') {
    return sanitizeStorageProfileId(explicitRequested);
  }

  const incomingKey = normalizeOneDriveAccountOwnerKey(params.incomingIdentity);
  const currentId = sanitizeStorageProfileId(params.currentProfileId);

  if (!params.currentProfileOwnerKey || params.currentProfileOwnerKey === incomingKey) {
    return currentId;
  }

  const baseSlug = sanitizeStorageProfileId(
    params.incomingIdentity.email || params.incomingIdentity.oneDriveUserId || 'onedrive'
  );
  return sanitizeStorageProfileId(`acct_${baseSlug}`);
}

export const ONEDRIVE_CLIENT_ID_STORAGE_KEY = 'mes_agendas_onedrive_client_id_v1';

export function readSavedOneDriveClientId(): string {
  try {
    if (typeof localStorage === 'undefined') return '';
    return String(localStorage.getItem(ONEDRIVE_CLIENT_ID_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function writeSavedOneDriveClientId(clientId: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const clean = String(clientId || '').trim();
    if (clean) {
      localStorage.setItem(ONEDRIVE_CLIENT_ID_STORAGE_KEY, clean);
    } else {
      localStorage.removeItem(ONEDRIVE_CLIENT_ID_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota / privacy errors
  }
}

export function getConfiguredOneDriveClientId(): string {
  try {
    const envObj = (import.meta as unknown as { env?: Record<string, unknown> })?.env;
    const raw = envObj?.VITE_ONEDRIVE_CLIENT_ID;
    const fromEnv = typeof raw === 'string' ? raw.trim() : '';
    if (fromEnv) return fromEnv;
  } catch {
    // Ignore env read errors
  }
  return readSavedOneDriveClientId();
}

function toBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/**
 * Calcul synchrone SHA-256 (FIPS 180-4) permettant de générer `code_challenge` PKCE S256
 * dans le tick synchrone exact du geste utilisateur avant `window.open(...)`.
 */
function sha256BytesSync(data: Uint8Array): Uint8Array {
  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const bitLenHi = Math.floor((data.length * 8) / 0x100000000);
  const bitLenLo = (data.length * 8) >>> 0;
  const paddedLen = (((data.length + 9 + 63) >> 6) << 6);
  const padded = new Uint8Array(paddedLen);
  padded.set(data);
  padded[data.length] = 0x80;
  const dv = new DataView(padded.buffer);
  dv.setUint32(paddedLen - 8, bitLenHi, false);
  dv.setUint32(paddedLen - 4, bitLenLo, false);

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = dv.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 =
        ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^
        ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^
        (w[i - 15] >>> 3);
      const s1 =
        ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^
        ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^
        (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const outDv = new DataView(out.buffer);
  outDv.setUint32(0, h0, false);
  outDv.setUint32(4, h1, false);
  outDv.setUint32(8, h2, false);
  outDv.setUint32(12, h3, false);
  outDv.setUint32(16, h4, false);
  outDv.setUint32(20, h5, false);
  outDv.setUint32(24, h6, false);
  outDv.setUint32(28, h7, false);
  return out;
}

export function createOneDrivePkcePairSync(): {
  codeVerifier: string;
  codeChallenge: string;
} {
  const randomBytes = crypto.getRandomValues(new Uint8Array(32));
  const codeVerifier = toBase64Url(randomBytes);
  const digest = sha256BytesSync(new TextEncoder().encode(codeVerifier));
  const codeChallenge = toBase64Url(digest);
  return { codeVerifier, codeChallenge };
}

export async function createOneDrivePkcePair(): Promise<{
  codeVerifier: string;
  codeChallenge: string;
}> {
  return createOneDrivePkcePairSync();
}

export function buildOneDriveOAuthUrlParams(params: {
  clientId: string;
  redirectUri: string;
  oauthState: string;
  codeChallenge: string;
  loginHintEmail?: string;
  mode: 'interactive' | 'reconnect';
}): URLSearchParams {
  const cleanHint =
    params.loginHintEmail && params.loginHintEmail.includes('@')
      ? params.loginHintEmail.trim()
      : '';
  const authParams = new URLSearchParams({
    client_id: params.clientId.trim(),
    response_type: 'code',
    redirect_uri: params.redirectUri,
    response_mode: 'query',
    scope: ONEDRIVE_OAUTH_SCOPE,
    state: params.oauthState,
    code_challenge: params.codeChallenge,
    code_challenge_method: 'S256',
  });
  if (params.mode === 'interactive' || !cleanHint) {
    authParams.set('prompt', 'select_account');
  }
  if (cleanHint) {
    authParams.set('login_hint', cleanHint);
  }
  return authParams;
}

/**
 * Échange un `code` d'autorisation OAuth 2.0 Microsoft contre `access_token` + `refresh_token`
 * en CORS pur navigateur (PKCE SPA, sans aucun `client_secret`).
 */
export async function exchangeOneDriveAuthCodeForTokens(params: {
  clientId: string;
  code: string;
  redirectUri: string;
  codeVerifier: string;
  scope?: string;
}): Promise<OneDriveOAuthFlowResult> {
  const cleanClientId = String(params.clientId ?? '').trim();
  const cleanCode = String(params.code ?? '').trim();
  const cleanVerifier = String(params.codeVerifier ?? '').trim();
  if (!cleanClientId || !cleanCode || !cleanVerifier) {
    throw new StorageEngineError(
      'Paramètres d\'échange PKCE Microsoft OneDrive incomplets (Client ID, code ou vérificateur manquant).',
      'ONEDRIVE_PKCE_PARAMS_MISSING'
    );
  }

  const body = new URLSearchParams({
    client_id: cleanClientId,
    grant_type: 'authorization_code',
    code: cleanCode,
    redirect_uri: params.redirectUri,
    code_verifier: cleanVerifier,
    scope: params.scope || ONEDRIVE_OAUTH_SCOPE,
  }).toString();

  const resp = await fetchWithNetworkGuard(ONEDRIVE_OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  });

  let parsed: {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number | string;
    scope?: string;
    error?: string;
    error_description?: string;
  } = {};
  try {
    parsed = (await resp.json()) as typeof parsed;
  } catch {
    parsed = {};
  }

  if (!resp.ok || !parsed.access_token) {
    const detail = parsed.error_description || parsed.error || `HTTP ${resp.status}`;
    throw new StorageEngineError(
      `Échec de l'échange OAuth2 PKCE Microsoft OneDrive (${String(detail).slice(0, 220)}).`,
      'ONEDRIVE_TOKEN_EXCHANGE_FAILED',
      { statusCode: resp.status }
    );
  }

  const expiresInSec = Math.max(60, Number(parsed.expires_in || 3600) || 3600);
  return {
    accessToken: parsed.access_token.trim(),
    refreshToken: parsed.refresh_token ? parsed.refresh_token.trim() : undefined,
    expiresInSec,
    tokenExpiresAt: Date.now() + expiresInSec * 1000,
    scope: parsed.scope,
  };
}

export interface SilentOneDriveRefreshParams {
  clientId?: string;
  refreshToken?: string;
  profileKey?: string;
  scope?: string;
}

type SilentOneDriveRefreshHandler = (
  params: SilentOneDriveRefreshParams
) => Promise<OneDriveOAuthFlowResult | null>;

const ONEDRIVE_REFRESH_FAILURE_COOLDOWN_MS = 30_000;
let silentOneDriveRefreshOverrideForTests: SilentOneDriveRefreshHandler | null = null;
const inFlightOneDriveRefreshByKey = new Map<string, Promise<OneDriveOAuthFlowResult | null>>();
const lastFailedOneDriveRefreshAtByKey = new Map<string, number>();

export function setSilentOneDriveRefreshOverrideForTests(
  handler: SilentOneDriveRefreshHandler | null
): void {
  silentOneDriveRefreshOverrideForTests = handler;
  inFlightOneDriveRefreshByKey.clear();
  lastFailedOneDriveRefreshAtByKey.clear();
}

export function resetSilentOneDriveRefreshCooldown(): void {
  lastFailedOneDriveRefreshAtByKey.clear();
}

/**
 * Rafraîchit silencieusement le jeton Microsoft OneDrive sans cookies tiers via `POST /token`
 * (`grant_type=refresh_token`), avec rotation automatique du nouveau `refresh_token` glissant
 * et déduplication des appels concurrents.
 */
export async function refreshOneDriveAccessToken(
  params: SilentOneDriveRefreshParams
): Promise<OneDriveOAuthFlowResult | null> {
  if (!isBrowserCurrentlyOnline()) {
    return null;
  }

  const dedupeKey = `${params.clientId || 'default'}|${params.profileKey || (params.refreshToken || '').slice(-16)}`;
  const existing = inFlightOneDriveRefreshByKey.get(dedupeKey);
  if (existing) {
    return existing;
  }

  if (silentOneDriveRefreshOverrideForTests) {
    const testTask = silentOneDriveRefreshOverrideForTests(params)
      .catch(() => null)
      .finally(() => {
        inFlightOneDriveRefreshByKey.delete(dedupeKey);
      });
    inFlightOneDriveRefreshByKey.set(dedupeKey, testTask);
    return testTask;
  }

  const clientId = String(params.clientId ?? '').trim() || getConfiguredOneDriveClientId();
  const refreshToken = String(params.refreshToken ?? '').trim();
  if (!clientId || !refreshToken) {
    return null;
  }

  const lastFailedAt = lastFailedOneDriveRefreshAtByKey.get(dedupeKey) ?? 0;
  if (lastFailedAt > 0 && Date.now() - lastFailedAt < ONEDRIVE_REFRESH_FAILURE_COOLDOWN_MS) {
    return null;
  }

  const refreshTask = (async (): Promise<OneDriveOAuthFlowResult | null> => {
    try {
      const body = new URLSearchParams({
        client_id: clientId,
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
        scope: params.scope || ONEDRIVE_OAUTH_SCOPE,
      }).toString();

      const resp = await fetchWithNetworkGuard(ONEDRIVE_OAUTH_TOKEN_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body,
      });

      if (!resp.ok) {
        if (resp.status === 400 || resp.status === 401 || resp.status === 403) {
          lastFailedOneDriveRefreshAtByKey.set(dedupeKey, Date.now());
        }
        return null;
      }

      const parsed = (await resp.json()) as {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number | string;
        scope?: string;
      };
      if (!parsed.access_token || !parsed.access_token.trim()) {
        return null;
      }

      lastFailedOneDriveRefreshAtByKey.delete(dedupeKey);
      const expiresInSec = Math.max(60, Number(parsed.expires_in || 3600) || 3600);
      return {
        accessToken: parsed.access_token.trim(),
        refreshToken: parsed.refresh_token ? parsed.refresh_token.trim() : refreshToken,
        expiresInSec,
        tokenExpiresAt: Date.now() + expiresInSec * 1000,
        scope: parsed.scope,
      };
    } catch {
      return null;
    }
  })().finally(() => {
    inFlightOneDriveRefreshByKey.delete(dedupeKey);
  });

  inFlightOneDriveRefreshByKey.set(dedupeKey, refreshTask);
  return refreshTask;
}

/**
 * Interroge Microsoft Graph `/v1.0/me` (avec repli automatique sur `/v1.0/me/drive` si `mail`
 * est vide sur certains comptes personnels ou si seul le périmètre `Files.ReadWrite` est accordé)
 * pour identifier le compte Microsoft connecté et valider immédiatement le jeton Bearer.
 */
export async function fetchOneDriveAccountIdentity(
  accessToken: string
): Promise<OneDriveAccountIdentity> {
  const cleanToken = String(accessToken ?? '').trim();
  if (!cleanToken) {
    throw new StorageEngineError('Jeton OAuth2 Microsoft OneDrive manquant.', 'CLOUD_TOKEN_MISSING');
  }

  const meUrl = 'https://graph.microsoft.com/v1.0/me?$select=id,displayName,mail,userPrincipalName';
  const meResp = await fetchWithNetworkGuard(meUrl, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${cleanToken}`,
    },
  });

  if (meResp.status === 401) {
    let detail = '';
    try {
      const errText = await meResp.text();
      if (errText) detail = errText.slice(0, 180);
    } catch {
      // Ignorer
    }
    throw new StorageEngineError(
      `Jeton Microsoft OneDrive refusé ou expiré (HTTP 401${detail ? ` : ${detail}` : ''}).`,
      'CLOUD_AUTH_EXPIRED',
      { statusCode: 401 }
    );
  }

  let meParsed: {
    id?: string;
    displayName?: string;
    mail?: string | null;
    userPrincipalName?: string | null;
  } = {};
  const meOk = meResp.ok;
  if (meOk) {
    try {
      meParsed = (await meResp.json()) as typeof meParsed;
    } catch {
      meParsed = {};
    }
  }

  const meMail = String(meParsed.mail ?? '').trim();
  const meUpn = String(meParsed.userPrincipalName ?? '').trim();
  const meDisplayName = String(meParsed.displayName ?? '').trim();
  const meId = String(meParsed.id ?? '').trim();

  let driveId = '';
  let driveType = '';
  let driveOwnerEmail = '';
  let driveOwnerDisplayName = '';
  let driveOwnerId = '';
  let driveOk = false;

  if (!meOk || !meMail) {
    try {
      const driveUrl = 'https://graph.microsoft.com/v1.0/me/drive?$select=id,driveType,owner';
      const driveResp = await fetchWithNetworkGuard(driveUrl, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${cleanToken}`,
        },
      });
      if (driveResp.status === 401) {
        throw new StorageEngineError(
          'Jeton Microsoft OneDrive refusé ou expiré (HTTP 401).',
          'CLOUD_AUTH_EXPIRED',
          { statusCode: 401 }
        );
      }
      if (driveResp.ok) {
        driveOk = true;
        const driveBody = (await driveResp.json()) as {
          id?: string;
          driveType?: string;
          owner?: {
            user?: {
              id?: string;
              displayName?: string;
              email?: string;
            };
          };
        };
        driveId = String(driveBody.id ?? '').trim();
        driveType = String(driveBody.driveType ?? '').trim();
        driveOwnerEmail = String(driveBody.owner?.user?.email ?? '').trim();
        driveOwnerDisplayName = String(driveBody.owner?.user?.displayName ?? '').trim();
        driveOwnerId = String(driveBody.owner?.user?.id ?? '').trim();
      }
    } catch (err) {
      if (err instanceof StorageEngineError && err.code === 'CLOUD_AUTH_EXPIRED') {
        throw err;
      }
    }
  }

  if (!meOk && !driveOk) {
    if (meResp.status === 403) {
      throw new StorageEngineError(
        'Permissions Microsoft OneDrive insuffisantes ou jeton expiré (HTTP 403).',
        'CLOUD_AUTH_EXPIRED',
        { statusCode: 403 }
      );
    }
    throw new StorageEngineError(
      `Impossible de vérifier le compte Microsoft OneDrive (HTTP ${meResp.status}).`,
      'ONEDRIVE_IDENTITY_FAILED',
      { statusCode: meResp.status }
    );
  }

  const cleanUpnEmail = meUpn.includes('@') && !meUpn.includes('#EXT#') ? meUpn : '';
  const email =
    meMail || driveOwnerEmail || cleanUpnEmail || meUpn || 'compte-personnel@onedrive.local';
  const displayName = meDisplayName || driveOwnerDisplayName || email || 'Compte Microsoft OneDrive';
  const oneDriveUserId = meId || driveOwnerId || driveId || email || 'onedrive_user';

  return {
    email,
    displayName,
    oneDriveUserId,
    ...(driveId ? { driveId } : {}),
    ...(driveType ? { driveType } : {}),
  };
}

function parseOAuthParamsFromSearchOrHash(rawSearch: string, rawHash: string): Record<string, string> {
  const out: Record<string, string> = {};
  const cleanSearch = rawSearch.startsWith('?') ? rawSearch.slice(1) : rawSearch;
  const cleanHash = rawHash.startsWith('#') ? rawHash.slice(1) : rawHash;
  for (const source of [cleanSearch, cleanHash]) {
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

/**
 * Si la page s'exécute dans la popup de retour OAuth 2.0 Microsoft OneDrive (`state=onedrive_...`),
 * relaie immédiatement `code` ou `error` par `window.opener.postMessage` puis ferme la popup.
 */
export function relayOneDriveOAuthPopupCallbackIfPresent(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (!window.opener || window.opener === window) return false;
    const paramsMap = parseOAuthParamsFromSearchOrHash(
      window.location.search || '',
      window.location.hash || ''
    );
    if (!paramsMap.state || !paramsMap.state.startsWith('onedrive_')) {
      return false;
    }
    if (!paramsMap.code && !paramsMap.error) {
      return false;
    }
    const targetOrigin =
      window.location.origin && window.location.origin !== 'null'
        ? window.location.origin
        : '*';
    window.opener.postMessage(paramsMap, targetOrigin);
    window.close();
    return true;
  } catch {
    return false;
  }
}

relayOneDriveOAuthPopupCallbackIfPresent();

/**
 * Lance le flux OAuth 2.0 + PKCE (`S256`) Microsoft OneDrive 100 % navigateur :
 * - ouvre directement `login.microsoftonline.com/common/oauth2/v2.0/authorize` dans une popup
 *   déclenchée sur le geste utilisateur (fonctionnel même dans une iframe comme AI Studio Preview),
 * - bascule en redirection pleine page sur navigateur mobile autonome hors iframe si la popup est bloquée,
 * - échange immédiatement le `code` contre `access_token` + `refresh_token` via `POST /token`.
 */
export async function openOneDriveOAuthFlow(params: {
  clientId?: string;
  loginHintEmail?: string;
  isReconnect?: boolean;
  forceAccountSelection?: boolean;
  profileId?: string;
  rootFolderName?: string;
  idb?: StandaloneIdbStore;
}): Promise<OneDriveOAuthFlowResult> {
  if (typeof window === 'undefined') {
    throw new StorageEngineError(
      'Flux interactif OAuth2 Microsoft OneDrive indisponible hors navigateur.',
      'OAUTH_UNSUPPORTED_ENV'
    );
  }
  if (window.location?.protocol === 'file:') {
    throw new StorageEngineError(
      'L\'authentification interactive OAuth2 Microsoft nécessite http:// ou https://. Depuis un fichier local (file:), collez directement un jeton d\'accès OneDrive.',
      'CLOUD_OAUTH_FILE_PROTOCOL'
    );
  }

  const clientId = String(params.clientId ?? '').trim() || getConfiguredOneDriveClientId();
  if (!clientId) {
    throw new StorageEngineError(
      'Identifiant d\'application Microsoft (Client ID Entra / Azure) requis pour ouvrir l\'authentification OneDrive, ou saisissez directement un jeton d\'accès OAuth2.',
      'OAUTH_CLIENT_ID_MISSING'
    );
  }
  if (!isBrowserCurrentlyOnline()) {
    throw new StorageEngineError(
      'Connexion Internet indisponible : impossible de contacter Microsoft Identity Platform hors ligne.',
      'NETWORK_OFFLINE'
    );
  }

  const { codeVerifier, codeChallenge } = createOneDrivePkcePairSync();
  const stateBytes = crypto.getRandomValues(new Uint8Array(18));
  const oauthState = `onedrive_${toBase64Url(stateBytes)}`;
  const redirectUri = `${window.location.origin}${window.location.pathname}`;

  const useReconnectMode = Boolean(
    params.isReconnect &&
      params.loginHintEmail &&
      params.loginHintEmail.includes('@') &&
      !params.forceAccountSelection
  );
  const authParams = buildOneDriveOAuthUrlParams({
    clientId,
    redirectUri,
    oauthState,
    codeChallenge,
    loginHintEmail: params.loginHintEmail,
    mode: useReconnectMode ? 'reconnect' : 'interactive',
  });
  const authUrl = `${ONEDRIVE_OAUTH_AUTHORIZE_URL}?${authParams.toString()}`;

  const pendingStatePromise = params.idb
    ? params.idb.putKeyVal(
        ONEDRIVE_PENDING_OAUTH_STATE_KEY,
        JSON.stringify({
          state: oauthState,
          clientId,
          codeVerifier,
          redirectUri,
          profileId: sanitizeStorageProfileId(params.profileId),
          rootFolderName: String(params.rootFolderName || DEFAULT_PERSONAL_ONEDRIVE_FOLDER).trim(),
          createdAtMs: Date.now(),
        })
      )
    : Promise.resolve();

  const popupFeatures =
    'width=540,height=680,menubar=no,toolbar=no,status=no,resizable=yes,scrollbars=yes';
  const popup = window.open(authUrl, 'MesAgendasOneDriveOAuth', popupFeatures);

  if (!popup) {
    await pendingStatePromise.catch(() => {});
    if (isLikelyMobileViewportOrBrowser() && !isRunningInsideIframe()) {
      window.location.assign(authUrl);
      throw new StorageEngineError(
        'Redirection vers la page d\'authentification Microsoft OneDrive en cours…',
        'OAUTH_REDIRECT_IN_PROGRESS'
      );
    }
    throw new StorageEngineError(
      'La fenêtre d\'authentification Microsoft OneDrive a été bloquée par le navigateur. Autorisez les fenêtres surgissantes ou collez un jeton d\'accès OAuth2.',
      'OAUTH_POPUP_BLOCKED'
    );
  }

  await pendingStatePromise.catch(() => {});

  const authCode = await new Promise<string>((resolve, reject) => {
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
        const desc = oauthParams.error_description
          ? ` : ${oauthParams.error_description.slice(0, 140)}`
          : '';
        reject(
          new StorageEngineError(
            `Authentification Microsoft OneDrive annulée ou refusée (${oauthParams.error}${desc}).`,
            'OAUTH_ACCESS_DENIED'
          )
        );
        return true;
      }
      if (oauthParams.code) {
        settled = true;
        cleanup();
        try {
          popup.close();
        } catch {
          // Ignorer
        }
        resolve(oauthParams.code.trim());
        return true;
      }
      return false;
    };

    const onMessage = (ev: MessageEvent): void => {
      if (settled) return;
      if (ev.origin !== window.location.origin && ev.source !== popup) return;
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
              'Fenêtre d\'authentification Microsoft OneDrive refermée avant validation.',
              'OAUTH_POPUP_CLOSED'
            )
          );
          return;
        }
        if (popup.location && popup.location.origin === window.location.origin) {
          const paramsMap = parseOAuthParamsFromSearchOrHash(
            popup.location.search || '',
            popup.location.hash || ''
          );
          completeWithParams(paramsMap);
        }
      } catch {
        // Cross-origin tant que l'utilisateur s'authentifie sur login.microsoftonline.com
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
          'Délai d\'authentification Microsoft OneDrive dépassé (3 minutes).',
          'OAUTH_TIMEOUT'
        )
      );
    }, 180_000);
  });

  if (params.idb) {
    await params.idb.deleteKeyVal(ONEDRIVE_PENDING_OAUTH_STATE_KEY).catch(() => {});
  }

  resetSilentOneDriveRefreshCooldown();
  return exchangeOneDriveAuthCodeForTokens({
    clientId,
    code: authCode,
    redirectUri,
    codeVerifier,
  });
}

/**
 * Détecte et consomme un retour OAuth 2.0 + PKCE Microsoft OneDrive (`?code=...&state=onedrive_...`),
 * échange immédiatement le `code` contre `access_token` + `refresh_token` et nettoie la barre d'adresse.
 */
export async function consumePendingOneDriveOAuthRedirect(
  idb: StandaloneIdbStore
): Promise<{
  accessToken: string;
  refreshToken?: string;
  tokenExpiresAt: number;
  clientId: string;
  profileId: string;
  rootFolderName: string;
} | null> {
  if (typeof window === 'undefined') return null;
  if (relayOneDriveOAuthPopupCallbackIfPresent()) {
    return null;
  }

  const paramsMap = parseOAuthParamsFromSearchOrHash(
    window.location.search || '',
    window.location.hash || ''
  );
  if (!paramsMap.state || !paramsMap.state.startsWith('onedrive_')) {
    return null;
  }

  const rawPending = await idb.getKeyVal(ONEDRIVE_PENDING_OAUTH_STATE_KEY);
  await idb.deleteKeyVal(ONEDRIVE_PENDING_OAUTH_STATE_KEY);

  try {
    window.history.replaceState(null, document.title, window.location.pathname);
  } catch {
    // Ignorer
  }

  if (!paramsMap.code || !rawPending) {
    return null;
  }

  try {
    const pending = JSON.parse(rawPending) as {
      state?: string;
      clientId?: string;
      codeVerifier?: string;
      redirectUri?: string;
      profileId?: string;
      rootFolderName?: string;
      createdAtMs?: number;
    };
    if (pending.state !== paramsMap.state || !pending.clientId || !pending.codeVerifier) {
      return null;
    }
    if (
      typeof pending.createdAtMs === 'number' &&
      Date.now() - pending.createdAtMs > 15 * 60_000
    ) {
      return null;
    }

    const redirectUri =
      pending.redirectUri || `${window.location.origin}${window.location.pathname}`;
    const exchanged = await exchangeOneDriveAuthCodeForTokens({
      clientId: pending.clientId,
      code: paramsMap.code,
      redirectUri,
      codeVerifier: pending.codeVerifier,
    });

    return {
      accessToken: exchanged.accessToken,
      refreshToken: exchanged.refreshToken,
      tokenExpiresAt: exchanged.tokenExpiresAt,
      clientId: pending.clientId,
      profileId: sanitizeStorageProfileId(pending.profileId),
      rootFolderName: String(
        pending.rootFolderName || DEFAULT_PERSONAL_ONEDRIVE_FOLDER
      ).trim(),
    };
  } catch {
    return null;
  }
}

export async function getLastActiveCloudProvider(
  idb: StandaloneIdbStore
): Promise<CloudProviderKind | null> {
  const raw = await idb.getKeyVal(ACTIVE_CLOUD_PROVIDER_KEY);
  if (raw === 'onedrive' || raw === 'gdrive') {
    return raw;
  }
  return null;
}

export async function setLastActiveCloudProvider(
  idb: StandaloneIdbStore,
  provider: CloudProviderKind | null
): Promise<void> {
  if (!provider) {
    await idb.deleteKeyVal(ACTIVE_CLOUD_PROVIDER_KEY);
    return;
  }
  await idb.putKeyVal(ACTIVE_CLOUD_PROVIDER_KEY, provider);
}

/**
 * Gestionnaire central des sessions et jetons chiffrés Microsoft OneDrive par profil utilisateur,
 * avec préfixes IndexedDB 100 % dédiés (`onedrive_*`) sans aucune collision avec `GoogleDriveSessionManager`.
 */
export class OneDriveSessionManager {
  private readonly idb: StandaloneIdbStore;
  private readonly inMemoryTokensByProfile = new Map<string, StoredOneDriveTokenPayload>();

  constructor(idb: StandaloneIdbStore) {
    this.idb = idb;
  }

  private getAesKeyId(profileId: string): string {
    return `${ONEDRIVE_AES_KEY_PREFIX}${sanitizeStorageProfileId(profileId)}`;
  }

  private getEncryptedTokenKeyId(profileId: string): string {
    return `${ONEDRIVE_TOKEN_ENC_PREFIX}${sanitizeStorageProfileId(profileId)}`;
  }

  private getSessionMetaKeyId(profileId: string): string {
    return `${ONEDRIVE_SESSION_META_PREFIX}${sanitizeStorageProfileId(profileId)}`;
  }

  async getActiveProfileId(): Promise<string> {
    const stored = await this.idb.getKeyVal(ONEDRIVE_ACTIVE_PROFILE_KEY);
    return sanitizeStorageProfileId(stored);
  }

  async setActiveProfileId(profileId: string): Promise<string> {
    const clean = sanitizeStorageProfileId(profileId);
    await this.idb.putKeyVal(ONEDRIVE_ACTIVE_PROFILE_KEY, clean);
    return clean;
  }

  purgeInMemoryCredentials(profileId?: string): void {
    if (profileId) {
      this.inMemoryTokensByProfile.delete(sanitizeStorageProfileId(profileId));
      return;
    }
    this.inMemoryTokensByProfile.clear();
  }

  getInMemoryTokenSnapshot(profileId: string): StoredOneDriveTokenPayload | null {
    const found = this.inMemoryTokensByProfile.get(sanitizeStorageProfileId(profileId));
    return found ? { ...found } : null;
  }

  private async getOrCreateProfileAesKey(
    profileId: string,
    create: boolean
  ): Promise<CryptoKey | null> {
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
    tokenPayload: Omit<StoredOneDriveTokenPayload, 'savedAtIso'>
  ): Promise<void> {
    const cleanProfile = sanitizeStorageProfileId(profileId);
    const fullPayload: StoredOneDriveTokenPayload = {
      accessToken: String(tokenPayload.accessToken ?? '').trim(),
      refreshToken: tokenPayload.refreshToken
        ? String(tokenPayload.refreshToken).trim()
        : undefined,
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

  async loadEncryptedTokenForProfile(
    profileId: string
  ): Promise<StoredOneDriveTokenPayload | null> {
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
      ) as StoredOneDriveTokenPayload;
      if (!payload || typeof payload.accessToken !== 'string' || !payload.accessToken.trim()) {
        return null;
      }
      this.inMemoryTokensByProfile.set(cleanProfile, { ...payload });
      return { ...payload };
    } catch {
      return null;
    }
  }

  async getProfileSessionMeta(profileId: string): Promise<OneDriveProfileSessionMeta | null> {
    const cleanProfile = sanitizeStorageProfileId(profileId);
    const raw = await this.idb.getKeyVal(this.getSessionMetaKeyId(cleanProfile));
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as OneDriveProfileSessionMeta;
      if (!parsed || typeof parsed !== 'object') return null;
      return {
        ...parsed,
        profileId: cleanProfile,
      };
    } catch {
      return null;
    }
  }

  async putProfileSessionMeta(meta: OneDriveProfileSessionMeta): Promise<void> {
    const cleanProfile = sanitizeStorageProfileId(meta.profileId);
    const normalized: OneDriveProfileSessionMeta = {
      ...meta,
      profileId: cleanProfile,
    };
    await this.idb.putKeyVal(this.getSessionMetaKeyId(cleanProfile), JSON.stringify(normalized));
  }

  async updateProfileSyncMetadata(
    profileId: string,
    patch: Partial<
      Pick<
        OneDriveProfileSessionMeta,
        | 'cachedRootTarget'
        | 'lastSyncedAt'
        | 'tokenExpiresAt'
        | 'hasRefreshToken'
        | 'authRenewalRequired'
        | 'lastAuthError'
        | 'rootFolderName'
      >
    >
  ): Promise<OneDriveProfileSessionMeta | null> {
    const existing = await this.getProfileSessionMeta(profileId);
    if (!existing) return null;
    const updated: OneDriveProfileSessionMeta = {
      ...existing,
      ...patch,
    };
    await this.putProfileSessionMeta(updated);
    return updated;
  }

  async clearProfileSessionAndTokens(profileId: string): Promise<void> {
    const cleanProfile = sanitizeStorageProfileId(profileId);
    this.purgeInMemoryCredentials(cleanProfile);
    await this.idb.deleteKeyVal(this.getEncryptedTokenKeyId(cleanProfile));
    await this.idb.deleteCryptoKey(this.getAesKeyId(cleanProfile));
    await this.idb.deleteKeyVal(this.getSessionMetaKeyId(cleanProfile));
  }

  async listKnownProfiles(): Promise<OneDriveProfileSessionMeta[]> {
    const rows = await this.idb.listKeyValsByPrefix(ONEDRIVE_SESSION_META_PREFIX);
    const out: OneDriveProfileSessionMeta[] = [];
    for (const row of rows) {
      try {
        const parsed = JSON.parse(row.value) as OneDriveProfileSessionMeta;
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
