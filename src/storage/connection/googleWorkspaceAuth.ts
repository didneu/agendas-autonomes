/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Authentification Google directe en 1 clic côté client (OAuth Google Drive v3)
 * avec mise en cache strictement en mémoire vive du jeton d'accès et purge immédiate
 * à la déconnexion ou au changement d'utilisateur, tout en préservant le démarrage 100 % hors-ligne.
 */

import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  type Auth,
  type User,
} from 'firebase/auth';
import appletAuthConfig from '../../../firebase-applet-config.json';
import { StorageEngineError } from './storageTypesAndSession';

export const SCOPES = ['https://www.googleapis.com/auth/drive'] as const;

export interface GoogleWorkspaceSignInResult {
  accessToken: string;
  tokenExpiresAt: number;
  email: string;
  displayName: string;
  googleUserId: string;
}

export interface GoogleWorkspaceSignInOptions {
  loginHintEmail?: string;
  isReconnect?: boolean;
  forceAccountSelection?: boolean;
}

type TestSignInHandler = (
  options?: GoogleWorkspaceSignInOptions
) => Promise<GoogleWorkspaceSignInResult>;

let cachedAppInstance: FirebaseApp | null = null;
let cachedAuthInstance: Auth | null = null;
let isSigningIn = false;
// Jeton OAuth conservé exclusivement en mémoire vive (jamais dans localStorage ni sessionStorage).
let cachedAccessToken: string | null = null;
let cachedSignedInEmail: string | null = null;
let authListenerUnsubscribe: (() => void) | null = null;
let testSignInOverride: TestSignInHandler | null = null;

function isBrowserOnlineSafe(): boolean {
  try {
    return typeof navigator === 'undefined' || navigator.onLine !== false;
  } catch {
    return true;
  }
}

/**
 * Indique si l'authentification Google en 1 clic préconfigurée est disponible dans le contexte courant.
 * Désactivée proprement en mode fichier local pur (`file:`) pour garantir l'autonomie hors-ligne.
 */
export function isBuiltInGoogleWorkspaceAuthAvailable(): boolean {
  if (testSignInOverride) return true;
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  try {
    const proto = String(window.location?.protocol || '');
    if (proto !== 'http:' && proto !== 'https:') return false;
  } catch {
    return false;
  }
  return Boolean(appletAuthConfig?.apiKey && appletAuthConfig?.authDomain);
}

export function getBuiltInGoogleOAuthClientId(): string {
  return typeof appletAuthConfig?.oAuthClientId === 'string'
    ? appletAuthConfig.oAuthClientId.trim()
    : '';
}

function getOrCreateAuthInstance(): Auth | null {
  if (testSignInOverride) return null;
  if (!isBuiltInGoogleWorkspaceAuthAvailable()) return null;
  try {
    if (!cachedAppInstance) {
      cachedAppInstance =
        getApps().length > 0 ? getApp() : initializeApp(appletAuthConfig);
    }
    if (!cachedAuthInstance) {
      cachedAuthInstance = getAuth(cachedAppInstance);
    }
    return cachedAuthInstance;
  } catch {
    return null;
  }
}

/**
 * Initialise l'écouteur d'état d'authentification afin de purger immédiatement le jeton en mémoire
 * lorsque l'utilisateur se déconnecte ou qu'aucun jeton n'est actif.
 */
export function initGoogleWorkspaceAuth(
  onAuthSuccess?: (user: { email: string | null; displayName: string | null; uid: string }, token: string) => void,
  onAuthFailure?: () => void
): () => void {
  if (testSignInOverride) {
    if (cachedAccessToken) {
      onAuthSuccess?.(
        { email: cachedSignedInEmail, displayName: cachedSignedInEmail, uid: 'test-uid' },
        cachedAccessToken
      );
    } else {
      onAuthFailure?.();
    }
    return () => {};
  }

  const auth = getOrCreateAuthInstance();
  if (!auth) {
    onAuthFailure?.();
    return () => {};
  }

  if (authListenerUnsubscribe) {
    try {
      authListenerUnsubscribe();
    } catch {
      // Ignorer
    }
    authListenerUnsubscribe = null;
  }

  try {
    authListenerUnsubscribe = onAuthStateChanged(auth, (user: User | null) => {
      if (user) {
        if (cachedAccessToken) {
          cachedSignedInEmail = user.email ?? null;
          onAuthSuccess?.(user, cachedAccessToken);
        } else if (!isSigningIn) {
          cachedAccessToken = null;
          cachedSignedInEmail = null;
          onAuthFailure?.();
        }
      } else {
        cachedAccessToken = null;
        cachedSignedInEmail = null;
        onAuthFailure?.();
      }
    });
    return authListenerUnsubscribe;
  } catch {
    onAuthFailure?.();
    return () => {};
  }
}

/**
 * Construit les paramètres OAuth personnalisés pour l'ouverture de popup Google :
 * - Lors d'une première connexion ou d'un changement explicite de compte : `prompt: 'select_account'`.
 * - Lors d'une reconnexion express d'un compte déjà connu (`isReconnect` + `loginHintEmail`) :
 *   omet `select_account` afin que Google renouvelle immédiatement la session sans redemander de choisir le compte.
 */
export function buildGoogleWorkspacePopupCustomParameters(
  options?: GoogleWorkspaceSignInOptions
): Record<string, string> {
  const cleanHint =
    options?.loginHintEmail && options.loginHintEmail.includes('@')
      ? options.loginHintEmail.trim()
      : '';
  const useExpressReconnect = Boolean(
    options?.isReconnect && cleanHint && !options?.forceAccountSelection
  );
  const customParams: Record<string, string> = {};
  if (!useExpressReconnect) {
    customParams.prompt = 'select_account';
  }
  if (cleanHint) {
    customParams.login_hint = cleanHint;
  }
  return customParams;
}

/**
 * Lance l'authentification Google en 1 clic (doit être appelée directement depuis un clic utilisateur).
 */
export async function signInWithGoogleWorkspacePopup(
  options?: GoogleWorkspaceSignInOptions
): Promise<GoogleWorkspaceSignInResult> {
  if (!isBrowserOnlineSafe()) {
    throw new StorageEngineError(
      'Connexion Internet indisponible : impossible de lancer la connexion Google hors ligne.',
      'NETWORK_OFFLINE'
    );
  }

  if (testSignInOverride) {
    isSigningIn = true;
    try {
      const mocked = await testSignInOverride(options);
      cachedAccessToken = mocked.accessToken;
      cachedSignedInEmail = mocked.email;
      return mocked;
    } finally {
      isSigningIn = false;
    }
  }

  const auth = getOrCreateAuthInstance();
  if (!auth) {
    throw new StorageEngineError(
      'Connexion Google directe indisponible dans cet environnement hors navigateur HTTP/HTTPS.',
      'OAUTH_UNSUPPORTED_ENV'
    );
  }

  const provider = new GoogleAuthProvider();
  for (const scope of SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters(buildGoogleWorkspacePopupCustomParameters(options));

  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new StorageEngineError(
        'Aucun jeton Google Drive reçu après la validation du compte Google.',
        'CLOUD_TOKEN_MISSING'
      );
    }

    cachedAccessToken = credential.accessToken.trim();
    cachedSignedInEmail = result.user.email ?? null;
    return {
      accessToken: cachedAccessToken,
      tokenExpiresAt: Date.now() + 55 * 60 * 1000,
      email: (result.user.email || '').trim(),
      displayName: (result.user.displayName || result.user.email || '').trim(),
      googleUserId: (result.user.uid || '').trim(),
    };
  } catch (err: unknown) {
    if (err instanceof StorageEngineError) {
      throw err;
    }
    const errObj = err as { code?: string; message?: string };
    const code = String(errObj?.code || '');
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new StorageEngineError(
        'La fenêtre de connexion Google a été refermée avant validation.',
        'OAUTH_POPUP_CLOSED'
      );
    }
    if (code === 'auth/popup-blocked') {
      throw new StorageEngineError(
        'La fenêtre de connexion Google a été bloquée par le navigateur. Autorisez les fenêtres surgissantes pour ce site puis réessayez.',
        'OAUTH_POPUP_BLOCKED'
      );
    }
    if (code === 'auth/unauthorized-domain') {
      throw new StorageEngineError(
        `Domaine non autorisé pour l'authentification Google directe (${errObj?.message || code}).`,
        'OAUTH_UNAUTHORIZED_DOMAIN'
      );
    }
    throw new StorageEngineError(
      `Échec de la connexion Google (${errObj?.message || String(err)}).`,
      'OAUTH_SIGNIN_FAILED'
    );
  } finally {
    isSigningIn = false;
  }
}

export function getGoogleWorkspaceAccessToken(): string | null {
  return cachedAccessToken;
}

export function updateCachedGoogleWorkspaceToken(
  accessToken: string,
  email?: string | null
): void {
  const clean = String(accessToken ?? '').trim();
  if (!clean) return;
  cachedAccessToken = clean;
  if (email && email.includes('@')) {
    cachedSignedInEmail = email.trim();
  }
}

export function clearCachedGoogleWorkspaceToken(): void {
  cachedAccessToken = null;
  cachedSignedInEmail = null;
}

export async function signOutGoogleWorkspace(): Promise<void> {
  cachedAccessToken = null;
  cachedSignedInEmail = null;
  if (testSignInOverride) return;
  const auth = getOrCreateAuthInstance();
  if (!auth) return;
  try {
    await auth.signOut();
  } catch {
    // Ignorer hors-ligne
  }
}

export function setGoogleWorkspaceSignInOverrideForTests(
  handler: TestSignInHandler | null
): void {
  testSignInOverride = handler;
  if (!handler) {
    cachedAccessToken = null;
    cachedSignedInEmail = null;
  }
}
