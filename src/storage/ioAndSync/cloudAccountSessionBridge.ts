/**
 * @file src/storage/ioAndSync/cloudAccountSessionBridge.ts
 * @description Pont d'orchestration des sessions OAuth2 Cloud (`Google Drive` & `Microsoft OneDrive` PKCE)
 * pour `StorageEngine` : persistance chiffrée des jetons rafraîchis (`refresh_token` glissant inclus),
 * isolation stricte des profils multi-comptes, connexion/reconnexion/déconnexion et bascule de profil.
 */

import {
  StandaloneIdbStore,
  buildAuthRenewalMessage,
} from '../connection/idbAndConnectionHelpers.ts';
import {
  DEFAULT_PERSONAL_GDRIVE_FOLDER,
  GoogleDriveSessionManager,
  deriveIsolatedProfileIdForAccount,
  fetchGoogleDriveAccountIdentity,
  getConfiguredGoogleDriveClientId,
  normalizeGoogleAccountOwnerKey,
  resetSilentGoogleDriveRefreshCooldown,
  revokeGoogleDriveTokenBestEffort,
  sanitizeStorageProfileId,
  trySilentGoogleDriveOAuthRefresh,
  type GoogleDriveAccountIdentity,
  type GoogleDriveProfileSessionMeta,
} from '../connection/googleDriveAccountSession.ts';
import {
  clearCachedGoogleWorkspaceToken,
  getBuiltInGoogleOAuthClientId,
  signOutGoogleWorkspace,
  updateCachedGoogleWorkspaceToken,
} from '../connection/googleWorkspaceAuth.ts';
import {
  DEFAULT_PERSONAL_ONEDRIVE_FOLDER,
  OneDriveSessionManager,
  deriveIsolatedOneDriveProfileIdForAccount,
  fetchOneDriveAccountIdentity,
  getConfiguredOneDriveClientId,
  getLastActiveCloudProvider,
  normalizeOneDriveAccountOwnerKey,
  refreshOneDriveAccessToken,
  resetSilentOneDriveRefreshCooldown,
  setLastActiveCloudProvider,
  type OneDriveAccountIdentity,
  type OneDriveProfileSessionMeta,
} from '../connection/oneDriveAccountSession.ts';
import {
  StorageEngineError,
  type CloudConnectionConfig,
  type CloudProviderKind,
  type OAuthTokenRefreshHandler,
  type StorageAdapter,
  type StorageVaultConfig,
  type VaultPersistenceMode,
} from '../connection/storageTypesAndSession.ts';
import { CredentialVault } from '../vault/credentialVault.ts';
import { CloudRestStorageAdapter } from './cloudRestAdapter.ts';

export interface CloudSessionEngineHost {
  readonly idb: StandaloneIdbStore;
  readonly vault: CredentialVault;
  readonly gdriveSessions: GoogleDriveSessionManager;
  readonly onedriveSessions: OneDriveSessionManager;
  readonly boundRefreshOAuthToken: OAuthTokenRefreshHandler;
  getIsBrowserOnline(): boolean;
  getOAuthRefreshOverride(): OAuthTokenRefreshHandler | undefined;
  getActiveAdapter(): StorageAdapter;
  getGDriveMeta(): GoogleDriveProfileSessionMeta | null;
  setGDriveMeta(meta: GoogleDriveProfileSessionMeta | null): void;
  getOneDriveMeta(): OneDriveProfileSessionMeta | null;
  setOneDriveMeta(meta: OneDriveProfileSessionMeta | null): void;
  setLastSyncedAt(iso: string | null): void;
  clearAuthRenewalFlagOnRefresh(): void;
  prepareForAccountOrProfileSwitch(): void;
  configureAdapter(
    config: StorageVaultConfig,
    persistence?: { mode: VaultPersistenceMode; masterPin?: string },
    customAdapterOverride?: StorageAdapter
  ): Promise<void>;
  disconnectToFallbackMode(fallbackMode?: 'fsa' | 'browser'): Promise<void>;
}

function normalizeRequestedFolderSpec(raw: string | undefined, fallback: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return fallback;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return trimmed.replace(/^\/+|\/+$/g, '') || fallback;
}

export async function persistRefreshedGoogleDriveTokenOnHost(
  host: CloudSessionEngineHost,
  params: {
    profileId: string;
    accessToken: string;
    tokenExpiresAt?: number;
    refreshToken?: string;
    clientId?: string;
    accountEmail?: string;
  }
): Promise<void> {
  const cleanProfile = sanitizeStorageProfileId(
    params.profileId || host.idb.getProfileNamespace()
  );
  const cleanToken = String(params.accessToken ?? '').trim();
  if (!cleanToken) return;

  updateCachedGoogleWorkspaceToken(cleanToken, params.accountEmail);
  await host.gdriveSessions
    .saveEncryptedTokenForProfile(cleanProfile, {
      accessToken: cleanToken,
      refreshToken: params.refreshToken,
      tokenExpiresAt: params.tokenExpiresAt,
    })
    .catch(() => {});

  const existingMeta =
    host.getGDriveMeta() ??
    (await host.gdriveSessions.getProfileSessionMeta(cleanProfile).catch(() => null));
  if (existingMeta) {
    const updatedMeta: GoogleDriveProfileSessionMeta = {
      ...existingMeta,
      clientId: params.clientId || existingMeta.clientId,
      tokenExpiresAt: params.tokenExpiresAt ?? existingMeta.tokenExpiresAt,
      authRenewalRequired: false,
      lastAuthError: null,
    };
    host.setGDriveMeta(updatedMeta);
    await host.gdriveSessions.putProfileSessionMeta(updatedMeta).catch(() => {});
  }

  await updateUnlockedVaultCloudToken(host.vault, 'gdrive', {
    accessToken: cleanToken,
    refreshToken: params.refreshToken,
    tokenExpiresAt: params.tokenExpiresAt,
    clientId: params.clientId,
  });
  host.clearAuthRenewalFlagOnRefresh();
}

export async function persistRefreshedOneDriveTokenOnHost(
  host: CloudSessionEngineHost,
  params: {
    profileId: string;
    accessToken: string;
    tokenExpiresAt?: number;
    refreshToken?: string;
    clientId?: string;
  }
): Promise<void> {
  const cleanProfile = sanitizeStorageProfileId(
    params.profileId || host.idb.getProfileNamespace()
  );
  const cleanToken = String(params.accessToken ?? '').trim();
  if (!cleanToken) return;

  const prevStored = await host.onedriveSessions
    .loadEncryptedTokenForProfile(cleanProfile)
    .catch(() => null);
  const effectiveRefreshToken =
    (params.refreshToken && params.refreshToken.trim()) ||
    prevStored?.refreshToken ||
    undefined;

  await host.onedriveSessions
    .saveEncryptedTokenForProfile(cleanProfile, {
      accessToken: cleanToken,
      refreshToken: effectiveRefreshToken,
      tokenExpiresAt: params.tokenExpiresAt,
    })
    .catch(() => {});

  const existingMeta =
    host.getOneDriveMeta() ??
    (await host.onedriveSessions.getProfileSessionMeta(cleanProfile).catch(() => null));
  if (existingMeta) {
    const updatedMeta: OneDriveProfileSessionMeta = {
      ...existingMeta,
      clientId: params.clientId || existingMeta.clientId,
      tokenExpiresAt: params.tokenExpiresAt ?? existingMeta.tokenExpiresAt,
      hasRefreshToken: Boolean(effectiveRefreshToken),
      authRenewalRequired: false,
      lastAuthError: null,
    };
    host.setOneDriveMeta(updatedMeta);
    await host.onedriveSessions.putProfileSessionMeta(updatedMeta).catch(() => {});
  }

  await updateUnlockedVaultCloudToken(host.vault, 'onedrive', {
    accessToken: cleanToken,
    refreshToken: effectiveRefreshToken,
    tokenExpiresAt: params.tokenExpiresAt,
    clientId: params.clientId,
  });
  host.clearAuthRenewalFlagOnRefresh();
}

async function updateUnlockedVaultCloudToken(
  vault: CredentialVault,
  provider: CloudProviderKind,
  patch: {
    accessToken: string;
    refreshToken?: string;
    tokenExpiresAt?: number;
    clientId?: string;
  }
): Promise<void> {
  const vaultSummary = vault.getStateSummary();
  if (vaultSummary.locked) return;
  const unlocked = vault.getUnlockedConfig();
  if (!unlocked || unlocked.mode !== 'cloud' || unlocked.cloud?.provider !== provider) {
    return;
  }
  const updatedVaultCfg: StorageVaultConfig = {
    ...unlocked,
    cloud: {
      ...unlocked.cloud,
      clientId: patch.clientId || unlocked.cloud.clientId,
      ...(provider === 'onedrive' && patch.clientId
        ? { oneDriveClientId: patch.clientId }
        : {}),
      accessToken: patch.accessToken,
      refreshToken: patch.refreshToken ?? unlocked.cloud.refreshToken,
      tokenExpiresAt: patch.tokenExpiresAt ?? unlocked.cloud.tokenExpiresAt,
    },
  };
  if (vaultSummary.persistenceMode === 'quick' || vaultSummary.persistenceMode === 'none') {
    await vault.saveConfig(updatedVaultCfg, vaultSummary.persistenceMode).catch(() => {});
  }
}

export async function refreshCloudOAuthTokenForHost(
  host: CloudSessionEngineHost,
  cloudConfig: CloudConnectionConfig
): Promise<{ accessToken: string; refreshToken?: string; tokenExpiresAt?: number } | null> {
  const profileId = sanitizeStorageProfileId(
    cloudConfig.profileId || host.idb.getProfileNamespace()
  );
  const customHandler = host.getOAuthRefreshOverride();
  if (customHandler) {
    const customRes = await customHandler(cloudConfig);
    if (customRes?.accessToken && String(customRes.accessToken).trim()) {
      if (cloudConfig.provider === 'gdrive') {
        await persistRefreshedGoogleDriveTokenOnHost(host, {
          profileId,
          accessToken: customRes.accessToken,
          tokenExpiresAt: customRes.tokenExpiresAt,
          refreshToken: customRes.refreshToken ?? cloudConfig.refreshToken,
          clientId: cloudConfig.clientId,
          accountEmail: cloudConfig.accountEmail,
        });
      } else {
        await persistRefreshedOneDriveTokenOnHost(host, {
          profileId,
          accessToken: customRes.accessToken,
          tokenExpiresAt: customRes.tokenExpiresAt,
          refreshToken: customRes.refreshToken ?? cloudConfig.refreshToken,
          clientId: cloudConfig.oneDriveClientId || cloudConfig.clientId,
        });
      }
      return customRes;
    }
  }

  if (!host.getIsBrowserOnline()) {
    return null;
  }

  if (cloudConfig.provider === 'onedrive') {
    const storedToken = await host.onedriveSessions
      .loadEncryptedTokenForProfile(profileId)
      .catch(() => null);
    const odMeta =
      host.getOneDriveMeta() ??
      (await host.onedriveSessions.getProfileSessionMeta(profileId).catch(() => null));
    const resolvedClientId =
      String(
        cloudConfig.oneDriveClientId ||
          cloudConfig.clientId ||
          odMeta?.clientId ||
          getConfiguredOneDriveClientId() ||
          ''
      ).trim() || undefined;
    const resolvedRefreshToken =
      String(cloudConfig.refreshToken || storedToken?.refreshToken || '').trim() || undefined;

    const refreshed = await refreshOneDriveAccessToken({
      clientId: resolvedClientId,
      refreshToken: resolvedRefreshToken,
      profileKey: profileId,
    });
    if (!refreshed?.accessToken) {
      return null;
    }

    await persistRefreshedOneDriveTokenOnHost(host, {
      profileId,
      accessToken: refreshed.accessToken,
      refreshToken: refreshed.refreshToken,
      tokenExpiresAt: refreshed.tokenExpiresAt,
      clientId: resolvedClientId,
    });
    return {
      accessToken: refreshed.accessToken,
      refreshToken: refreshed.refreshToken,
      tokenExpiresAt: refreshed.tokenExpiresAt,
    };
  }

  const gdriveMeta = host.getGDriveMeta();
  const resolvedClientId =
    String(
      cloudConfig.clientId ||
        gdriveMeta?.clientId ||
        getConfiguredGoogleDriveClientId() ||
        getBuiltInGoogleOAuthClientId() ||
        ''
    ).trim() || undefined;
  const resolvedHint =
    String(cloudConfig.accountEmail || gdriveMeta?.accountEmail || '').trim() || undefined;

  const silentRes = await trySilentGoogleDriveOAuthRefresh({
    clientId: resolvedClientId,
    loginHintEmail: resolvedHint,
  });
  if (!silentRes?.accessToken) {
    return null;
  }

  await persistRefreshedGoogleDriveTokenOnHost(host, {
    profileId,
    accessToken: silentRes.accessToken,
    tokenExpiresAt: silentRes.tokenExpiresAt,
    refreshToken: cloudConfig.refreshToken,
    clientId: resolvedClientId,
    accountEmail: resolvedHint,
  });

  return {
    accessToken: silentRes.accessToken,
    tokenExpiresAt: silentRes.tokenExpiresAt,
  };
}

export async function hydrateCloudConfigFromSessionStores(
  host: CloudSessionEngineHost,
  cloudConfig: CloudConnectionConfig
): Promise<CloudConnectionConfig> {
  const cleanProfile = sanitizeStorageProfileId(
    cloudConfig.profileId || host.idb.getProfileNamespace()
  );
  await setLastActiveCloudProvider(host.idb, cloudConfig.provider).catch(() => {});

  if (cloudConfig.provider === 'onedrive') {
    const [storedMeta, storedToken] = await Promise.all([
      host.onedriveSessions.getProfileSessionMeta(cleanProfile).catch(() => null),
      host.onedriveSessions.loadEncryptedTokenForProfile(cleanProfile).catch(() => null),
    ]);
    if (storedMeta) {
      host.setOneDriveMeta({ ...storedMeta });
      host.setGDriveMeta(null);
    }
    return {
      ...cloudConfig,
      profileId: cleanProfile,
      accessToken: storedToken?.accessToken || cloudConfig.accessToken,
      refreshToken: storedToken?.refreshToken || cloudConfig.refreshToken,
      tokenExpiresAt: storedToken?.tokenExpiresAt ?? cloudConfig.tokenExpiresAt,
      clientId: cloudConfig.oneDriveClientId || cloudConfig.clientId || storedMeta?.clientId,
      oneDriveClientId:
        cloudConfig.oneDriveClientId || cloudConfig.clientId || storedMeta?.clientId,
      accountEmail: cloudConfig.accountEmail || storedMeta?.accountEmail,
      accountDisplayName: cloudConfig.accountDisplayName || storedMeta?.accountDisplayName,
      oneDriveUserId: cloudConfig.oneDriveUserId || storedMeta?.oneDriveUserId,
      cachedOneDriveRootTarget:
        cloudConfig.cachedOneDriveRootTarget ?? storedMeta?.cachedRootTarget ?? undefined,
    };
  }

  const [storedMeta, storedToken] = await Promise.all([
    host.gdriveSessions.getProfileSessionMeta(cleanProfile).catch(() => null),
    host.gdriveSessions.loadEncryptedTokenForProfile(cleanProfile).catch(() => null),
  ]);
  if (storedMeta) {
    host.setGDriveMeta({ ...storedMeta });
    host.setOneDriveMeta(null);
  }
  return {
    ...cloudConfig,
    profileId: cleanProfile,
    accessToken: storedToken?.accessToken || cloudConfig.accessToken,
    refreshToken: storedToken?.refreshToken || cloudConfig.refreshToken,
    tokenExpiresAt: storedToken?.tokenExpiresAt ?? cloudConfig.tokenExpiresAt,
    clientId: cloudConfig.clientId || storedMeta?.clientId,
    accountEmail: cloudConfig.accountEmail || storedMeta?.accountEmail,
    accountDisplayName: cloudConfig.accountDisplayName || storedMeta?.accountDisplayName,
    googleUserId: cloudConfig.googleUserId || storedMeta?.googleUserId,
    cachedRootFolderId:
      cloudConfig.cachedRootFolderId ?? storedMeta?.cachedRootFolderId ?? undefined,
  };
}

export async function connectGoogleDriveOnHost(
  host: CloudSessionEngineHost,
  params: {
    accessToken: string;
    refreshToken?: string;
    tokenExpiresAt?: number;
    clientId?: string;
    rootFolderName?: string;
    profileId?: string;
    persistence?: { mode: VaultPersistenceMode; masterPin?: string };
    fallbackIdentity?: Partial<GoogleDriveAccountIdentity>;
  }
): Promise<{ sessionMeta: GoogleDriveProfileSessionMeta; switchedProfile: boolean }> {
  const cleanToken = String(params.accessToken ?? '').trim();
  if (!cleanToken) {
    throw new StorageEngineError('Jeton OAuth2 Google Drive manquant.', 'CLOUD_TOKEN_MISSING');
  }

  let identity: GoogleDriveAccountIdentity;
  if (!host.getIsBrowserOnline() && params.fallbackIdentity?.email) {
    identity = {
      email: String(params.fallbackIdentity.email).trim(),
      displayName: String(
        params.fallbackIdentity.displayName || params.fallbackIdentity.email
      ).trim(),
      googleUserId: String(
        params.fallbackIdentity.googleUserId || params.fallbackIdentity.email
      ).trim(),
    };
  } else {
    identity = await fetchGoogleDriveAccountIdentity(cleanToken);
  }

  const currentProfileId = host.idb.getProfileNamespace();
  const currentMeta =
    host.getGDriveMeta() ??
    (await host.gdriveSessions.getProfileSessionMeta(currentProfileId));

  const targetProfileId = deriveIsolatedProfileIdForAccount({
    requestedProfileId: params.profileId,
    currentProfileId,
    currentProfileOwnerKey: currentMeta?.ownerAccountKey ?? null,
    incomingIdentity: identity,
  });

  const incomingOwnerKey = normalizeGoogleAccountOwnerKey(identity);
  const previousOwnerKey = currentMeta?.ownerAccountKey ?? null;
  const switchedAccountOrProfile =
    targetProfileId !== currentProfileId ||
    Boolean(previousOwnerKey && previousOwnerKey !== incomingOwnerKey);

  if (switchedAccountOrProfile) {
    host.prepareForAccountOrProfileSwitch();
    clearCachedGoogleWorkspaceToken();
  }

  host.idb.setProfileNamespace(targetProfileId);
  await host.gdriveSessions.setActiveProfileId(targetProfileId);
  await setLastActiveCloudProvider(host.idb, 'gdrive');

  const existingTargetMeta = await host.gdriveSessions.getProfileSessionMeta(targetProfileId);
  const resolvedFolderSpec = normalizeRequestedFolderSpec(
    params.rootFolderName || existingTargetMeta?.rootFolderName,
    DEFAULT_PERSONAL_GDRIVE_FOLDER
  );

  const reuseCachedFolderId =
    existingTargetMeta &&
    existingTargetMeta.ownerAccountKey === incomingOwnerKey &&
    existingTargetMeta.rootFolderName === resolvedFolderSpec
      ? existingTargetMeta.cachedRootFolderId
      : null;

  await host.gdriveSessions.saveEncryptedTokenForProfile(targetProfileId, {
    accessToken: cleanToken,
    refreshToken: params.refreshToken,
    tokenExpiresAt: params.tokenExpiresAt,
  });

  const resolvedClientId =
    params.clientId ||
    existingTargetMeta?.clientId ||
    getConfiguredGoogleDriveClientId() ||
    getBuiltInGoogleOAuthClientId() ||
    undefined;

  const cloudConfig: CloudConnectionConfig = {
    provider: 'gdrive',
    profileId: targetProfileId,
    clientId: resolvedClientId,
    accessToken: cleanToken,
    refreshToken: params.refreshToken,
    tokenExpiresAt: params.tokenExpiresAt,
    rootFolderName: resolvedFolderSpec,
    accountEmail: identity.email,
    accountDisplayName: identity.displayName,
    googleUserId: identity.googleUserId,
    cachedRootFolderId: reuseCachedFolderId ?? undefined,
  };

  resetSilentGoogleDriveRefreshCooldown();
  const gdriveAdapter = new CloudRestStorageAdapter(cloudConfig, host.boundRefreshOAuthToken);
  if (host.getIsBrowserOnline()) {
    await gdriveAdapter.isReady();
  }

  const nowIso = new Date().toISOString();
  const sessionMeta: GoogleDriveProfileSessionMeta = {
    profileId: targetProfileId,
    ownerAccountKey: incomingOwnerKey,
    accountEmail: identity.email,
    accountDisplayName: identity.displayName,
    googleUserId: identity.googleUserId,
    clientId: cloudConfig.clientId,
    rootFolderName: gdriveAdapter.getResolvedRootFolderName() || resolvedFolderSpec,
    cachedRootFolderId: gdriveAdapter.getCachedRootFolderId(),
    connectedAt: existingTargetMeta?.connectedAt || nowIso,
    lastSyncedAt: host.getIsBrowserOnline() ? nowIso : (existingTargetMeta?.lastSyncedAt ?? null),
    tokenExpiresAt: params.tokenExpiresAt ?? null,
    authRenewalRequired: false,
    lastAuthError: null,
  };

  host.setOneDriveMeta(null);
  host.setGDriveMeta({ ...sessionMeta });
  if (host.getIsBrowserOnline()) {
    host.setLastSyncedAt(sessionMeta.lastSyncedAt);
  }
  await host.gdriveSessions.putProfileSessionMeta(sessionMeta);

  const nextVaultConfig: StorageVaultConfig = {
    ...(host.vault.getUnlockedConfig() || {}),
    mode: 'cloud',
    cloud: {
      ...cloudConfig,
      rootFolderName: sessionMeta.rootFolderName,
      cachedRootFolderId: sessionMeta.cachedRootFolderId ?? undefined,
    },
  };

  await host.configureAdapter(nextVaultConfig, params.persistence, gdriveAdapter);
  return { sessionMeta: { ...sessionMeta }, switchedProfile: switchedAccountOrProfile };
}

export async function connectPersonalOneDriveOnHost(
  host: CloudSessionEngineHost,
  params: {
    accessToken: string;
    refreshToken?: string;
    tokenExpiresAt?: number;
    clientId?: string;
    rootFolderName?: string;
    profileId?: string;
    persistence?: { mode: VaultPersistenceMode; masterPin?: string };
    fallbackIdentity?: Partial<OneDriveAccountIdentity>;
  }
): Promise<{ sessionMeta: OneDriveProfileSessionMeta; switchedProfile: boolean }> {
  const cleanToken = String(params.accessToken ?? '').trim();
  if (!cleanToken) {
    throw new StorageEngineError('Jeton OAuth2 Microsoft OneDrive manquant.', 'CLOUD_TOKEN_MISSING');
  }

  let identity: OneDriveAccountIdentity;
  if (!host.getIsBrowserOnline() && params.fallbackIdentity?.email) {
    identity = {
      email: String(params.fallbackIdentity.email).trim(),
      displayName: String(
        params.fallbackIdentity.displayName || params.fallbackIdentity.email
      ).trim(),
      oneDriveUserId: String(
        params.fallbackIdentity.oneDriveUserId || params.fallbackIdentity.email
      ).trim(),
    };
  } else {
    identity = await fetchOneDriveAccountIdentity(cleanToken);
  }

  const currentProfileId = host.idb.getProfileNamespace();
  const currentMeta =
    host.getOneDriveMeta() ??
    (await host.onedriveSessions.getProfileSessionMeta(currentProfileId));

  const targetProfileId = deriveIsolatedOneDriveProfileIdForAccount({
    requestedProfileId: params.profileId,
    currentProfileId,
    currentProfileOwnerKey: currentMeta?.ownerAccountKey ?? null,
    incomingIdentity: identity,
  });

  const incomingOwnerKey = normalizeOneDriveAccountOwnerKey(identity);
  const previousOwnerKey = currentMeta?.ownerAccountKey ?? null;
  const switchedAccountOrProfile =
    targetProfileId !== currentProfileId ||
    Boolean(previousOwnerKey && previousOwnerKey !== incomingOwnerKey);

  if (switchedAccountOrProfile) {
    host.prepareForAccountOrProfileSwitch();
  }

  host.idb.setProfileNamespace(targetProfileId);
  await host.onedriveSessions.setActiveProfileId(targetProfileId);
  await setLastActiveCloudProvider(host.idb, 'onedrive');

  const existingTargetMeta = await host.onedriveSessions.getProfileSessionMeta(targetProfileId);
  const existingStoredToken = await host.onedriveSessions
    .loadEncryptedTokenForProfile(targetProfileId)
    .catch(() => null);
  const effectiveRefreshToken =
    (params.refreshToken && params.refreshToken.trim()) ||
    (!switchedAccountOrProfile ? existingStoredToken?.refreshToken : undefined) ||
    undefined;

  const resolvedFolderSpec = normalizeRequestedFolderSpec(
    params.rootFolderName || existingTargetMeta?.rootFolderName,
    DEFAULT_PERSONAL_ONEDRIVE_FOLDER
  );

  const reuseCachedTarget =
    existingTargetMeta &&
    existingTargetMeta.ownerAccountKey === incomingOwnerKey &&
    existingTargetMeta.rootFolderName === resolvedFolderSpec &&
    !params.rootFolderName
      ? existingTargetMeta.cachedRootTarget
      : null;

  await host.onedriveSessions.saveEncryptedTokenForProfile(targetProfileId, {
    accessToken: cleanToken,
    refreshToken: effectiveRefreshToken,
    tokenExpiresAt: params.tokenExpiresAt,
  });

  const resolvedClientId =
    String(
      params.clientId ||
        existingTargetMeta?.clientId ||
        getConfiguredOneDriveClientId() ||
        ''
    ).trim() || undefined;

  const cloudConfig: CloudConnectionConfig = {
    provider: 'onedrive',
    profileId: targetProfileId,
    clientId: resolvedClientId,
    oneDriveClientId: resolvedClientId,
    accessToken: cleanToken,
    refreshToken: effectiveRefreshToken,
    tokenExpiresAt: params.tokenExpiresAt,
    rootFolderName: resolvedFolderSpec,
    accountEmail: identity.email,
    accountDisplayName: identity.displayName,
    oneDriveUserId: identity.oneDriveUserId,
    cachedOneDriveRootTarget: reuseCachedTarget ?? undefined,
  };

  resetSilentOneDriveRefreshCooldown();
  const oneDriveAdapter = new CloudRestStorageAdapter(cloudConfig, host.boundRefreshOAuthToken);
  if (host.getIsBrowserOnline()) {
    await oneDriveAdapter.isReady();
  }

  const resolvedTarget = oneDriveAdapter.getCachedOneDriveRootTarget();
  const nowIso = new Date().toISOString();
  const sessionMeta: OneDriveProfileSessionMeta = {
    profileId: targetProfileId,
    ownerAccountKey: incomingOwnerKey,
    accountEmail: identity.email,
    accountDisplayName: identity.displayName,
    oneDriveUserId: identity.oneDriveUserId,
    clientId: resolvedClientId,
    rootFolderName: oneDriveAdapter.getResolvedRootFolderName() || resolvedFolderSpec,
    cachedRootTarget: resolvedTarget,
    connectedAt: existingTargetMeta?.connectedAt || nowIso,
    lastSyncedAt: host.getIsBrowserOnline() ? nowIso : (existingTargetMeta?.lastSyncedAt ?? null),
    tokenExpiresAt: params.tokenExpiresAt ?? null,
    hasRefreshToken: Boolean(effectiveRefreshToken),
    authRenewalRequired: false,
    lastAuthError: null,
  };

  host.setGDriveMeta(null);
  host.setOneDriveMeta({ ...sessionMeta });
  if (host.getIsBrowserOnline()) {
    host.setLastSyncedAt(sessionMeta.lastSyncedAt);
  }
  await host.onedriveSessions.putProfileSessionMeta(sessionMeta);

  const nextVaultConfig: StorageVaultConfig = {
    ...(host.vault.getUnlockedConfig() || {}),
    mode: 'cloud',
    cloud: {
      ...cloudConfig,
      rootFolderName: sessionMeta.rootFolderName,
      cachedOneDriveRootTarget: resolvedTarget ?? undefined,
    },
  };

  await host.configureAdapter(nextVaultConfig, params.persistence, oneDriveAdapter);
  return { sessionMeta: { ...sessionMeta }, switchedProfile: switchedAccountOrProfile };
}

export async function disconnectGoogleDriveOnHost(
  host: CloudSessionEngineHost,
  options?: { fallbackMode?: 'fsa' | 'browser' }
): Promise<{ revokedOnline: boolean; preservedProfileId: string }> {
  const profileId = host.idb.getProfileNamespace();
  const tokenSnap = await host.gdriveSessions.loadEncryptedTokenForProfile(profileId);
  const revokedOnline = await revokeGoogleDriveTokenBestEffort(tokenSnap?.accessToken);

  await host.idb.copyActiveMirrorToBrowserJson().catch(() => {});
  await host.gdriveSessions.clearProfileSessionAndTokens(profileId);
  await signOutGoogleWorkspace();
  const lastProvider = await getLastActiveCloudProvider(host.idb).catch(() => null);
  if (lastProvider === 'gdrive') {
    await setLastActiveCloudProvider(host.idb, null).catch(() => {});
  }
  host.setGDriveMeta(null);
  await host.disconnectToFallbackMode(options?.fallbackMode);

  return {
    revokedOnline,
    preservedProfileId: profileId,
  };
}

export async function disconnectPersonalOneDriveOnHost(
  host: CloudSessionEngineHost,
  options?: { fallbackMode?: 'fsa' | 'browser' }
): Promise<{ preservedProfileId: string }> {
  const profileId = host.idb.getProfileNamespace();
  await host.idb.copyActiveMirrorToBrowserJson().catch(() => {});
  await host.onedriveSessions.clearProfileSessionAndTokens(profileId);
  const lastProvider = await getLastActiveCloudProvider(host.idb).catch(() => null);
  if (lastProvider === 'onedrive') {
    await setLastActiveCloudProvider(host.idb, null).catch(() => {});
  }
  host.setOneDriveMeta(null);
  await host.disconnectToFallbackMode(options?.fallbackMode);

  return {
    preservedProfileId: profileId,
  };
}

export async function buildCloudSessionRestoreForProfile(
  host: CloudSessionEngineHost,
  profileId: string,
  preferredProvider?: CloudProviderKind | null,
  strictProviderOnly = false
): Promise<
  | {
      provider: 'gdrive';
      adapter: CloudRestStorageAdapter;
      gdriveMeta: GoogleDriveProfileSessionMeta;
      authRenewalRequired: boolean;
      authRenewalMessage: string | null;
      lastSyncedAt: string | null;
    }
  | {
      provider: 'onedrive';
      adapter: CloudRestStorageAdapter;
      onedriveMeta: OneDriveProfileSessionMeta;
      authRenewalRequired: boolean;
      authRenewalMessage: string | null;
      lastSyncedAt: string | null;
    }
  | null
> {
  const cleanProfile = sanitizeStorageProfileId(profileId);
  const lastProvider =
    preferredProvider ?? (await getLastActiveCloudProvider(host.idb).catch(() => null));
  const order: CloudProviderKind[] =
    strictProviderOnly && preferredProvider
      ? [preferredProvider]
      : lastProvider === 'onedrive'
        ? ['onedrive', 'gdrive']
        : ['gdrive', 'onedrive'];

  for (const candidate of order) {
    if (candidate === 'onedrive') {
      const savedMeta = await host.onedriveSessions.getProfileSessionMeta(cleanProfile);
      const savedToken = savedMeta
        ? await host.onedriveSessions.loadEncryptedTokenForProfile(cleanProfile)
        : null;
      if (savedMeta && savedToken?.accessToken) {
        await host.onedriveSessions.setActiveProfileId(cleanProfile);
        await setLastActiveCloudProvider(host.idb, 'onedrive');
        const adapter = new CloudRestStorageAdapter(
          {
            provider: 'onedrive',
            profileId: cleanProfile,
            clientId: savedMeta.clientId,
            oneDriveClientId: savedMeta.clientId,
            accessToken: savedToken.accessToken,
            refreshToken: savedToken.refreshToken,
            tokenExpiresAt: savedToken.tokenExpiresAt ?? savedMeta.tokenExpiresAt ?? undefined,
            rootFolderName: savedMeta.rootFolderName || DEFAULT_PERSONAL_ONEDRIVE_FOLDER,
            accountEmail: savedMeta.accountEmail,
            accountDisplayName: savedMeta.accountDisplayName,
            oneDriveUserId: savedMeta.oneDriveUserId,
            cachedOneDriveRootTarget: savedMeta.cachedRootTarget ?? undefined,
          },
          host.boundRefreshOAuthToken
        );
        const authRenewalRequired = Boolean(savedMeta.authRenewalRequired);
        return {
          provider: 'onedrive',
          adapter,
          onedriveMeta: { ...savedMeta },
          authRenewalRequired,
          authRenewalMessage: authRenewalRequired
            ? savedMeta.lastAuthError ||
              buildAuthRenewalMessage('cloud', new Error('Session Microsoft OneDrive expirée'))
            : null,
          lastSyncedAt: savedMeta.lastSyncedAt,
        };
      }
    } else {
      const savedMeta = await host.gdriveSessions.getProfileSessionMeta(cleanProfile);
      const savedToken = savedMeta
        ? await host.gdriveSessions.loadEncryptedTokenForProfile(cleanProfile)
        : null;
      if (savedMeta && savedToken?.accessToken) {
        await host.gdriveSessions.setActiveProfileId(cleanProfile);
        await setLastActiveCloudProvider(host.idb, 'gdrive');
        const adapter = new CloudRestStorageAdapter(
          {
            provider: 'gdrive',
            profileId: cleanProfile,
            clientId: savedMeta.clientId,
            accessToken: savedToken.accessToken,
            refreshToken: savedToken.refreshToken,
            tokenExpiresAt: savedToken.tokenExpiresAt ?? savedMeta.tokenExpiresAt ?? undefined,
            rootFolderName: savedMeta.rootFolderName || DEFAULT_PERSONAL_GDRIVE_FOLDER,
            accountEmail: savedMeta.accountEmail,
            accountDisplayName: savedMeta.accountDisplayName,
            googleUserId: savedMeta.googleUserId,
            cachedRootFolderId: savedMeta.cachedRootFolderId ?? undefined,
          },
          host.boundRefreshOAuthToken
        );
        const authRenewalRequired = Boolean(savedMeta.authRenewalRequired);
        return {
          provider: 'gdrive',
          adapter,
          gdriveMeta: { ...savedMeta },
          authRenewalRequired,
          authRenewalMessage: authRenewalRequired
            ? savedMeta.lastAuthError ||
              buildAuthRenewalMessage('cloud', new Error('Session Google Drive expirée'))
            : null,
          lastSyncedAt: savedMeta.lastSyncedAt,
        };
      }
    }
  }

  return null;
}
