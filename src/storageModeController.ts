/**
 * @file storageModeController.ts
 * @description Coordination pure (testable sous Node `tsx --test` sans import Vite `?raw`)
 * de la sélection de dossier local `fsa`, de l'activation `configureMode` (« Enregistrer & Activer »),
 * du déverrouillage PIN de session et de la réinitialisation du coffre-fort.
 */

import { appActivityTracker } from './activityTracker.ts';
import { normalizeBackupZipArchiveFilename } from './logic.ts';
import OfflineDB from './offlineStorage.ts';
import { googleSheetsEngine, storageEngine } from './standaloneCore.ts';
import {
  CloudRestStorageAdapter,
  DEFAULT_PERSONAL_GDRIVE_FOLDER,
  DEFAULT_PERSONAL_ONEDRIVE_FOLDER,
  FsaStorageAdapter,
  VAULT_KEY_FILENAME,
  buildStoredZipArchive,
  getBuiltInGoogleOAuthClientId,
  getConfiguredGoogleDriveClientId,
  getConfiguredOneDriveClientId,
  initGoogleWorkspaceAuth,
  isBuiltInGoogleWorkspaceAuthAvailable,
  requestPersistentBrowserStorage,
  signInWithGoogleWorkspacePopup,
  writeSafCompatibleCsvFile,
  writeSafCompatibleDirectoryFile,
  type CloudProviderKind,
  type ExportedVaultFileResult,
  type GoogleDriveAccountIdentity,
  type GoogleDriveOAuthFlowResult,
  type GoogleDriveProfileSessionMeta,
  type GoogleWorkspaceSignInResult,
  type ImportedVaultFileResult,
  type OneDriveAccountIdentity,
  type OneDriveOAuthFlowResult,
  type OneDriveProfileSessionMeta,
  type StorageMode,
  type StorageVaultConfig,
  type SyncBadgeColor,
  type VaultPersistenceMode,
} from './storageEngine.ts';

let lastLinkedFsaFolderName = '';
let lastAuthorizedFsaAdapter: FsaStorageAdapter | null = null;
let lastFsaPickedAndSyncedAtMs = 0;

export const StorageModeController = {
  hasUnlockedSessionPin(): boolean {
    return storageEngine.vault.hasUnlockedSessionPin();
  },

  getLinkedFsaDirectoryName(): string {
    const active = storageEngine.getActiveAdapter();
    if (active instanceof FsaStorageAdapter) {
      const handleName = active.getDirectoryName();
      if (handleName) {
        lastLinkedFsaFolderName = handleName;
        return handleName;
      }
    }
    if (lastAuthorizedFsaAdapter) {
      const cachedHandleName = lastAuthorizedFsaAdapter.getDirectoryName();
      if (cachedHandleName) {
        lastLinkedFsaFolderName = cachedHandleName;
        return cachedHandleName;
      }
    }
    return lastLinkedFsaFolderName;
  },

  setDegradedLocalSession(dismissed: boolean): void {
    storageEngine.setDegradedLocalSession(dismissed);
  },

  isDegradedLocalSession(): boolean {
    return storageEngine.isDegradedLocalSession();
  },

  async prepareFsaUserGestureIfActive(options?: { forceManual?: boolean }): Promise<void> {
    await storageEngine.prepareFsaUserGestureIfActive(options);
  },

  async verifyRemoteAdapterReady(active: { isReady: () => Promise<boolean> }): Promise<{
    ok: boolean;
    message: string;
  }> {
    try {
      const ready = await active.isReady();
      return ready
        ? { ok: true, message: 'OK' }
        : { ok: false, message: 'Le répertoire distant est indisponible ou non authentifié.' };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  },

  buildDirectoryFailureDiagnostic(params: {
    reasonCode: 'permission_denied' | 'gesture_required' | 'user_cancelled' | 'unsupported' | 'error';
    folderName?: string;
    detail?: string;
    isRemote?: boolean;
  }): {
    reasonCode: 'permission_denied' | 'gesture_required' | 'user_cancelled' | 'unsupported' | 'error';
    diagnosticTitle: string;
    leadMessage: string;
    diagnosticMessage: string;
  } {
    const folderLabel = params.folderName ? `« ${params.folderName} »` : 'configuré';
    const cleanDetail = String(params.detail || '').trim();

    if (params.reasonCode === 'unsupported') {
      return {
        reasonCode: 'unsupported',
        diagnosticTitle: 'Connexion au dossier local non disponible',
        leadMessage:
          "Ce navigateur ne prend pas en charge l'accès direct à un répertoire local ou virtuel synchronisé. Vos éléments et sous-éléments restent utilisables en mémoire locale.",
        diagnosticMessage: [
          `Diagnostic : Accès direct au répertoire local indisponible sur ce navigateur.`,
          `Cause : L'API système d'accès aux dossiers (File System Access) n'est pas prise en charge par ce navigateur ou ce contexte d'exécution.`,
          `Marche à suivre :`,
          `1. Ouvrez l'application dans un navigateur compatible (Chrome, Edge, Brave ou Opera récent) pour lier directement votre dossier local ou virtuel.`,
          `2. Ou cliquez sur « Fermer » (ou appuyez sur Échap) pour travailler sur vos éléments et sous-éléments en mémoire locale du navigateur.`,
        ].join('\n'),
      };
    }

    if (params.reasonCode === 'gesture_required') {
      return {
        reasonCode: 'gesture_required',
        diagnosticTitle: 'Autorisation d’accès au dossier synchronisé requise',
        leadMessage: params.folderName
          ? `Pour synchroniser vos éléments et sous-éléments avec le dossier ${folderLabel}, le navigateur demande une confirmation par clic.`
          : `Aucun dossier synchronisé actif n'a pu être ouvert automatiquement sans action utilisateur. Cliquez sur « Autoriser l'accès au dossier… » pour sélectionner votre répertoire et lancer la synchronisation.`,
        diagnosticMessage: [
          `Diagnostic : En attente de geste utilisateur pour déverrouiller l'accès au répertoire ${params.folderName ? folderLabel : 'local ou virtuel'}.`,
          `Cause : Par sécurité (W3C File System Access / Android SAF), le navigateur bloque l'ouverture automatique de la boîte d'autorisation hors clic direct (${cleanDetail || 'SecurityError : activation utilisateur requise'}).`,
          `Marche à suivre :`,
          `1. Cliquez sur « Autoriser l'accès au dossier… » ci-dessous puis validez l'autorisation de lecture et d'écriture dans la fenêtre système.`,
          `2. Dès validation, la synchronisation complète de vos agendas, éléments et sous-éléments démarre immédiatement.`,
          `3. Si vous préférez travailler hors dossier synchronisé, fermez cette fenêtre (bouton « × », bouton « Fermer » ou touche Échap) pour utiliser la mémoire locale sans redemande automatique.`,
        ].join('\n'),
      };
    }

    if (params.isRemote) {
      return {
        reasonCode: 'error',
        diagnosticTitle: 'Échec de connexion au répertoire distant',
        leadMessage:
          "La connexion au serveur de synchronisation configuré a échoué à l'ouverture. Vos éléments et sous-éléments locaux restent protégés.",
        diagnosticMessage: [
          `Diagnostic : Impossible de joindre ou d'authentifier le répertoire distant (${params.folderName || 'serveur'}).`,
          `Cause précise : ${cleanDetail || 'Connexion réseau refusée ou identifiants invalides.'}`,
          `Marche à suivre :`,
          `1. Vérifiez votre connexion réseau ainsi que l'URL et le jeton d'accès dans Menu ➔ Stockage & Sécurité.`,
          `2. Fermez cette fenêtre (bouton « × », bouton « Fermer » ou touche Échap) pour continuer à gérer vos éléments et sous-éléments en mémoire locale.`,
        ].join('\n'),
      };
    }

    const isCancelled = params.reasonCode === 'user_cancelled';
    const isDenied = params.reasonCode === 'permission_denied';
    const title = isDenied
      ? 'Accès au répertoire synchronisé refusé'
      : isCancelled
        ? 'Sélection ou autorisation du répertoire annulée'
        : 'Échec de connexion au répertoire synchronisé';

    const lead = isDenied
      ? `L'autorisation de lecture/écriture sur le répertoire ${folderLabel} a été refusée. Vos éléments et sous-éléments ne sont pas synchronisés avec le dossier.`
      : isCancelled
        ? `La demande d'autorisation d'accès au répertoire a été annulée avant validation. Vos éléments et sous-éléments restent enregistrés uniquement en mémoire locale.`
        : `Une erreur a empêché l'accès au répertoire ${folderLabel}. Vos éléments et sous-éléments locaux restent préservés dans le navigateur.`;

    const causeLine = isDenied
      ? `Permission d'accès en lecture/écriture refusée par l'utilisateur ou bloquée par le navigateur (${cleanDetail || 'NotAllowedError / permission denied'}).`
      : isCancelled
        ? `Ouverture ou validation du dossier annulée par l'utilisateur (${cleanDetail || 'AbortError'}).`
        : `Échec technique lors de la connexion au répertoire (${cleanDetail || 'erreur inattendue'}).`;

    return {
      reasonCode: params.reasonCode,
      diagnosticTitle: title,
      leadMessage: lead,
      diagnosticMessage: [
        `Diagnostic : Connexion au répertoire ${params.folderName ? folderLabel : 'local ou virtuel'} non établie.`,
        `Cause précise : ${causeLine}`,
        `Marche à suivre :`,
        `1. Cliquez sur « Autoriser l'accès au dossier… » ci-dessous (ou plus tard via l'en-tête / Menu ➔ Stockage & Sécurité) et accordez l'accès en lecture et écriture à votre répertoire (ex. Mes-agendas_autonomes).`,
        `2. Si le navigateur a mémorisé un refus permanent, réinitialisez l'autorisation de fichiers à gauche de la barre d'adresse du navigateur puis cliquez à nouveau sur « Autoriser l'accès au dossier… ».`,
        `3. Ou fermez manuellement cette fenêtre (« × », « Fermer » ou touche Échap) pour travailler en mode dégradé sur la mémoire locale sans perte de vos éléments et sous-éléments.`,
      ].join('\n'),
    };
  },

  /**
   * Initialise et sélectionne par défaut le mode Dossier local PC/Mac (`fsa`) au démarrage de l'interface
   * lorsqu'aucun coffre verrouillé ni adaptateur distant actif n'est déjà configuré.
   */
  async ensureFsaDefaultMode(): Promise<StorageMode> {
    const vaultSummary = storageEngine.vault.getStateSummary();
    if (vaultSummary.locked && vaultSummary.persistenceMode === 'pin') {
      return storageEngine.getActiveAdapter().mode;
    }
    const active = storageEngine.getActiveAdapter();
    if (active.isRemoteNetworkAdapter) {
      return active.mode;
    }
    if (
      vaultSummary.modeHint &&
      vaultSummary.modeHint !== 'fsa' &&
      vaultSummary.modeHint !== 'browser'
    ) {
      return active.mode;
    }
    if (active.mode !== 'fsa') {
      await storageEngine.configureAdapter({ mode: 'fsa' });
    }
    return 'fsa';
  },

  /**
   * Routine d'auto-connexion et de synchronisation immédiate déclenchée dès `DOMContentLoaded`
   * et à chaque rafraîchissement.
   */
  async autoConnectAndSync(): Promise<{
    connected: boolean;
    synced: boolean;
    locked: boolean;
    mode: StorageMode;
    badgeColor: SyncBadgeColor;
    authRenewalRequired: boolean;
    updatedFromRemote: boolean;
  }> {
    await requestPersistentBrowserStorage().catch(() => false);
    await storageEngine.vault.hydrateFromPersistentBackup().catch(() => false);

    const isBrowserDom = typeof window !== 'undefined' && typeof document !== 'undefined';
    if (isBrowserDom) {
      const locStr = `${window.location?.search || ''}${window.location?.hash || ''}`;
      if (locStr.includes('onedrive_')) {
        const odRedir = await this.consumePendingOneDriveOAuthRedirectIfAny().catch(() => null);
        if (odRedir?.connected) {
          const stOd = storageEngine.getStatus();
          return {
            connected: stOd.badgeColor === 'green',
            synced: true,
            locked: false,
            mode: stOd.mode,
            badgeColor: stOd.badgeColor,
            authRenewalRequired: Boolean(stOd.authRenewalRequired),
            updatedFromRemote: true,
          };
        }
      } else if (locStr.includes('gdrive_')) {
        const gdRedir = await this.consumePendingGoogleDriveOAuthRedirect().catch(() => null);
        if (gdRedir?.connected) {
          const stGd = storageEngine.getStatus();
          return {
            connected: stGd.badgeColor === 'green',
            synced: true,
            locked: false,
            mode: stGd.mode,
            badgeColor: stGd.badgeColor,
            authRenewalRequired: Boolean(stGd.authRenewalRequired),
            updatedFromRemote: true,
          };
        }
      }
    }

    const vaultSummary = storageEngine.vault.getStateSummary();
    if (vaultSummary.locked && vaultSummary.persistenceMode === 'pin') {
      const st = storageEngine.getStatus();
      return {
        connected: false,
        synced: false,
        locked: true,
        mode: st.mode,
        badgeColor: st.badgeColor,
        authRenewalRequired: false,
        updatedFromRemote: false,
      };
    }

    let reloadedDuringUnlock = false;
    const shouldUnlockSavedVault =
      (vaultSummary.hasStoredVault && vaultSummary.persistenceMode === 'quick') ||
      (!vaultSummary.hasStoredVault &&
        vaultSummary.persistenceMode === 'none' &&
        vaultSummary.modeHint !== null &&
        (!isBrowserDom || vaultSummary.modeHint !== 'browser'));

    if (shouldUnlockSavedVault) {
      const currentMode = storageEngine.getActiveAdapter().mode;
      if (
        !storageEngine.vault.getUnlockedConfig() ||
        (vaultSummary.modeHint && currentMode !== vaultSummary.modeHint)
      ) {
        try {
          const unlockedCfg = await storageEngine.unlockAndActivateSavedVault();
          if (unlockedCfg?.googleSheetsClientId !== undefined) {
            await googleSheetsEngine.setClientId(unlockedCfg.googleSheetsClientId);
          }
          storageEngine.resetLocalWriteCooldown();
          if (await OfflineDB.hasOfflineUnsyncedAgendas().catch(() => false)) {
            await storageEngine.flushPendingSyncQueue().catch(() => ({ synced: 0, remaining: 0 }));
            const pullRes = await OfflineDB.pullAndMergeFromRemoteStorage({
              forceFullCheck: true,
              bypassPeekCache: true,
            }).catch(() => ({ updated: false, updatedAgendaIds: [] }));
            reloadedDuringUnlock = pullRes.updated;
          } else {
            const rel = await OfflineDB.reloadFromStorageEngine({ pushLocalIfRemoteEmpty: false }).catch(
              () => null
            );
            reloadedDuringUnlock = Boolean(rel?.activeAgenda);
          }
        } catch {
          // Garde le mode local opérationnel
        }
      }
    } else if (storageEngine.getActiveAdapter().mode === 'browser') {
      await storageEngine.restoreLastActiveCloudSessionIfAny().catch(() => null);
    }
    if (isBrowserDom && storageEngine.getActiveAdapter().mode === 'browser') {
      await this.ensureFsaDefaultMode();
    }

    storageEngine.resetLocalWriteCooldown();
    let updatedFromRemote = reloadedDuringUnlock;
    let initialSyncCompleted = false;
    const active = storageEngine.getActiveAdapter();

    if (active instanceof FsaStorageAdapter) {
      const cachedName = await active.peekCachedDirectoryName().catch(() => null);
      if (cachedName) {
        lastLinkedFsaFolderName = cachedName;
      }
      const ready = await active.isReady().catch(() => false);
      if (ready) {
        lastAuthorizedFsaAdapter = active;
        storageEngine.setDegradedLocalSession(false);
        if (OfflineDB.hasNoUserModifiedLocalAgendas()) {
          const prev = await OfflineDB.prepareBeforeInitialDirectoryLink();
          const rel = await OfflineDB.reloadFromStorageEngine({
            pushLocalIfRemoteEmpty: prev.length > 0,
            previousLocalBeforeLink: prev,
          }).catch(() => null);
          updatedFromRemote = updatedFromRemote || Boolean(rel?.activeAgenda);
          initialSyncCompleted = true;
        } else {
          await OfflineDB.flushPendingSaves().catch(() => {});
          await storageEngine.flushPendingSyncQueue().catch(() => ({ synced: 0, remaining: 0 }));
          const pullRes = await OfflineDB.pullAndMergeFromRemoteStorage({
            forceFullCheck: true,
            bypassPeekCache: true,
          }).catch(() => ({
            updated: false,
            updatedAgendaIds: [],
          }));
          updatedFromRemote = updatedFromRemote || pullRes.updated;
          initialSyncCompleted = true;
        }
      }
    } else if (active.isRemoteNetworkAdapter) {
      const connCheck = await this.verifyRemoteAdapterReady(active);
      if (connCheck.ok) {
        storageEngine.setDegradedLocalSession(false);
        if (OfflineDB.hasNoUserModifiedLocalAgendas()) {
          const prev = await OfflineDB.prepareBeforeInitialDirectoryLink();
          const rel = await OfflineDB.reloadFromStorageEngine({
            pushLocalIfRemoteEmpty: prev.length > 0,
            previousLocalBeforeLink: prev,
          }).catch(() => null);
          updatedFromRemote = updatedFromRemote || Boolean(rel?.activeAgenda);
          initialSyncCompleted = true;
        } else {
          await OfflineDB.flushPendingSaves().catch(() => {});
          await storageEngine.flushPendingSyncQueue().catch(() => ({ synced: 0, remaining: 0 }));
          const pullRes = await OfflineDB.pullAndMergeFromRemoteStorage({
            forceFullCheck: true,
            bypassPeekCache: true,
          }).catch(() => ({
            updated: false,
            updatedAgendaIds: [],
          }));
          updatedFromRemote = updatedFromRemote || pullRes.updated;
          initialSyncCompleted = true;
        }
      }
    }

    const finalSt = storageEngine.getStatus();
    const isConnected =
      active instanceof FsaStorageAdapter
        ? storageEngine.isFsaDirectoryAuthorized() && finalSt.badgeColor === 'green'
        : active.isRemoteNetworkAdapter
          ? initialSyncCompleted && finalSt.badgeColor === 'green'
          : finalSt.badgeColor === 'green';

    return {
      connected: isConnected,
      synced: initialSyncCompleted || updatedFromRemote,
      locked: false,
      mode: finalSt.mode,
      badgeColor: finalSt.badgeColor,
      authRenewalRequired: Boolean(finalSt.authRenewalRequired),
      updatedFromRemote,
    };
  },

  async runFullInitialSyncAfterAccessGrant(): Promise<void> {
    storageEngine.setDegradedLocalSession(false);
    storageEngine.resetLocalWriteCooldown();
    if (OfflineDB.hasNoUserModifiedLocalAgendas()) {
      const prev = await OfflineDB.prepareBeforeInitialDirectoryLink();
      await OfflineDB.reloadFromStorageEngine({
        pushLocalIfRemoteEmpty: prev.length > 0,
        previousLocalBeforeLink: prev,
      });
    } else {
      await OfflineDB.flushPendingSaves().catch(() => {});
      await storageEngine.flushPendingSyncQueue().catch(() => ({ synced: 0, remaining: 0 }));
      await OfflineDB.pullAndMergeFromRemoteStorage({
        forceFullCheck: true,
        bypassPeekCache: true,
      });
    }
  },

  async resumeFsaSessionOnUserGesture(): Promise<boolean> {
    const active = storageEngine.getActiveAdapter();
    if (!(active instanceof FsaStorageAdapter)) {
      return false;
    }
    storageEngine.setDegradedLocalSession(false);
    storageEngine.resetLocalWriteCooldown();
    const noUserMods = OfflineDB.hasNoUserModifiedLocalAgendas();
    const resumed = await storageEngine.resumeFsaSessionOnUserGesture({
      skipAutoFlush: noUserMods,
    });
    if (resumed) {
      await appActivityTracker.trackPromise('connect', 'Connexion en cours...', async () => {
        lastAuthorizedFsaAdapter = active;
        const dirName = active.getDirectoryName();
        if (dirName) {
          lastLinkedFsaFolderName = dirName;
        }
        await this.runFullInitialSyncAfterAccessGrant().catch(() => {});
      });
    }
    return resumed;
  },

  /**
   * Section 1 — Démarrage : Vérifie immédiatement la connexion au répertoire local/virtuel ou distant configuré.
   * - Si la permission/connexion est déjà active : exécute la synchronisation initiale complète.
   * - Sinon : tente immédiatement la demande d'autorisation système (`requestPermission` si un dossier
   *   est mémorisé, ou `showDirectoryPicker`), lance la synchronisation complète dès validation, ou renvoie
   *   une invitation de geste utilisateur (`gesture_required`) / un diagnostic d'erreur explicite copiable.
   */
  async verifyStartupDirectoryAndInitialSync(): Promise<{
    ok: boolean;
    connected: boolean;
    synced: boolean;
    locked: boolean;
    folderName: string;
    reasonCode?: 'permission_denied' | 'gesture_required' | 'user_cancelled' | 'unsupported' | 'error';
    diagnosticTitle?: string;
    leadMessage?: string;
    diagnosticMessage?: string;
  }> {
    const initial = await this.autoConnectAndSync();
    const folderHint = this.getLinkedFsaDirectoryName();

    if (initial.locked) {
      return {
        ok: true,
        connected: false,
        synced: false,
        locked: true,
        folderName: folderHint,
      };
    }

    const active = storageEngine.getActiveAdapter();
    if (active.isRemoteNetworkAdapter) {
      if (initial.connected) {
        return {
          ok: true,
          connected: true,
          synced: true,
          locked: false,
          folderName: active.mode,
        };
      }
      const remoteCheck = await this.verifyRemoteAdapterReady(active);
      if (remoteCheck.ok) {
        await this.runFullInitialSyncAfterAccessGrant().catch(() => {});
        return {
          ok: true,
          connected: true,
          synced: true,
          locked: false,
          folderName: active.mode,
        };
      }
      const remoteLabel =
        active instanceof CloudRestStorageAdapter
          ? active.getCloudConfigSnapshot().provider === 'onedrive'
            ? 'Microsoft OneDrive'
            : 'Google Drive'
          : active.mode.toUpperCase();
      const diag = this.buildDirectoryFailureDiagnostic({
        reasonCode: 'error',
        folderName: remoteLabel,
        detail: remoteCheck.message,
        isRemote: true,
      });
      return {
        ok: false,
        connected: false,
        synced: false,
        locked: false,
        folderName: active.mode,
        ...diag,
      };
    }

    if (initial.connected) {
      return {
        ok: true,
        connected: true,
        synced: true,
        locked: false,
        folderName: folderHint,
      };
    }

    // Mode FSA non encore connecté : tenter immédiatement la demande d'autorisation système
    if (!FsaStorageAdapter.isSupported()) {
      const diag = this.buildDirectoryFailureDiagnostic({
        reasonCode: 'unsupported',
        folderName: folderHint,
      });
      return {
        ok: false,
        connected: false,
        synced: false,
        locked: false,
        folderName: folderHint,
        ...diag,
      };
    }

    if (active instanceof FsaStorageAdapter) {
      const cachedDirName = (await active.peekCachedDirectoryName().catch(() => null)) || folderHint;
      if (cachedDirName) {
        lastLinkedFsaFolderName = cachedDirName;
      }

      if (active.hasLiveDirectoryHandle()) {
        try {
          const permRes = await active.requestSessionPermissionDetailed(true, { fromAutoBoot: true });
          if (permRes.granted) {
            const noUserMods = OfflineDB.hasNoUserModifiedLocalAgendas();
            await storageEngine.resumeFsaSessionOnUserGesture({
              skipAutoFlush: noUserMods,
              fromAutoBoot: true,
            });
            lastAuthorizedFsaAdapter = active;
            await this.runFullInitialSyncAfterAccessGrant();
            return {
              ok: true,
              connected: true,
              synced: true,
              locked: false,
              folderName: this.getLinkedFsaDirectoryName() || cachedDirName,
            };
          }
          const diag = this.buildDirectoryFailureDiagnostic({
            reasonCode:
              permRes.reason === 'gesture_required'
                ? 'gesture_required'
                : permRes.reason === 'user_cancelled'
                  ? 'user_cancelled'
                  : permRes.reason === 'permission_denied'
                    ? 'permission_denied'
                    : 'error',
            folderName: cachedDirName || 'Dossier configuré',
            detail: permRes.errorMessage,
          });
          return {
            ok: false,
            connected: false,
            synced: false,
            locked: false,
            folderName: cachedDirName,
            ...diag,
          };
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : String(err);
          const diag = this.buildDirectoryFailureDiagnostic({
            reasonCode: 'error',
            folderName: cachedDirName || 'Dossier configuré',
            detail: errMsg,
          });
          return {
            ok: false,
            connected: false,
            synced: false,
            locked: false,
            folderName: cachedDirName,
            ...diag,
          };
        }
      }

      // Aucun dossier encore mémorisé : tenter immédiatement l'ouverture du sélecteur système
      try {
        const picked = await this.pickFsaDirectory({ mode: 'quick' });
        return {
          ok: true,
          connected: true,
          synced: true,
          locked: false,
          folderName: picked.directoryName,
        };
      } catch (err) {
        const errName =
          err && typeof err === 'object' ? String((err as { name?: unknown }).name || '') : '';
        const errMsg = err instanceof Error ? err.message : String(err);
        const isSecurityGesture =
          errName === 'SecurityError' || /user gesture|activation/i.test(errMsg);
        const isAbort = errName === 'AbortError' || /abort|cancel|annul/i.test(errMsg);
        const isNotAllowed = errName === 'NotAllowedError' || /notallowed|denied|refus/i.test(errMsg);

        const diag = this.buildDirectoryFailureDiagnostic({
          reasonCode: isSecurityGesture
            ? 'gesture_required'
            : isAbort
              ? 'user_cancelled'
              : isNotAllowed
                ? 'permission_denied'
                : 'error',
          detail: `${errName ? `${errName}: ` : ''}${errMsg}`,
        });

        return {
          ok: false,
          connected: false,
          synced: false,
          locked: false,
          folderName: '',
          ...diag,
        };
      }
    }

    return {
      ok: true,
      connected: initial.connected,
      synced: initial.synced,
      locked: false,
      folderName: folderHint,
    };
  },

  /**
   * Garantit qu'un répertoire local/virtuel ou serveur distant est connecté et synchronisé.
   * Capture le geste utilisateur SYNCHRONEMENT avant tout `await` (conformité Chromium / Android SAF).
   */
  async ensureExternalDirectoryOrServerConnected(): Promise<{
    connected: boolean;
    synced?: boolean;
    directoryName: string;
    reasonCode?: 'permission_denied' | 'gesture_required' | 'user_cancelled' | 'unsupported' | 'error';
    diagnosticTitle?: string;
    leadMessage?: string;
    errorMessage?: string;
  }> {
    storageEngine.setDegradedLocalSession(false);
    void storageEngine.prepareFsaUserGestureIfActive({ forceManual: true });

    const active = storageEngine.getActiveAdapter();
    if (active.isRemoteNetworkAdapter) {
      return appActivityTracker.trackPromise('connect', 'Connexion en cours...', async () => {
        const check = await this.verifyRemoteAdapterReady(active);
        if (check.ok) {
          await this.runFullInitialSyncAfterAccessGrant().catch(() => {});
          return { connected: true, synced: true, directoryName: active.mode };
        }
        const remoteLabel =
          active instanceof CloudRestStorageAdapter
            ? active.getCloudConfigSnapshot().provider === 'onedrive'
              ? 'Microsoft OneDrive'
              : 'Google Drive'
            : active.mode.toUpperCase();
        const diag = this.buildDirectoryFailureDiagnostic({
          reasonCode: 'error',
          folderName: remoteLabel,
          detail: check.message,
          isRemote: true,
        });
        return {
          connected: false,
          directoryName: active.mode,
          reasonCode: diag.reasonCode,
          diagnosticTitle: diag.diagnosticTitle,
          leadMessage: diag.leadMessage,
          errorMessage: diag.diagnosticMessage,
        };
      });
    }

    if (active instanceof FsaStorageAdapter && storageEngine.isFsaDirectoryAuthorized()) {
      await this.runFullInitialSyncAfterAccessGrant().catch(() => {});
      return {
        connected: true,
        synced: true,
        directoryName: active.getDirectoryName() || lastLinkedFsaFolderName,
      };
    }

    if (!FsaStorageAdapter.isSupported()) {
      const diag = this.buildDirectoryFailureDiagnostic({
        reasonCode: 'unsupported',
        folderName: lastLinkedFsaFolderName,
      });
      return {
        connected: false,
        directoryName: '',
        reasonCode: diag.reasonCode,
        diagnosticTitle: diag.diagnosticTitle,
        leadMessage: diag.leadMessage,
        errorMessage: diag.diagnosticMessage,
      };
    }

    try {
      // Si un handle est en mémoire et n'a pas déjà essuyé un refus permanent ('denied'),
      // `requestSessionPermissionDetailed` invoque `dirHandle.requestPermission` SYNCHRONEMENT avant tout `await`.
      if (
        active instanceof FsaStorageAdapter &&
        active.hasLiveDirectoryHandle() &&
        !active.wasLastPermissionDenied()
      ) {
        const cachedName = active.getDirectoryName() || lastLinkedFsaFolderName;
        const permRes = await active.requestSessionPermissionDetailed(true, { fromAutoBoot: false });
        if (permRes.granted) {
          return await appActivityTracker.trackPromise('connect', 'Connexion en cours...', async () => {
            const noUserMods = OfflineDB.hasNoUserModifiedLocalAgendas();
            await storageEngine.resumeFsaSessionOnUserGesture({
              skipAutoFlush: noUserMods,
              fromAutoBoot: true,
            });
            lastAuthorizedFsaAdapter = active;
            if (active.getDirectoryName()) {
              lastLinkedFsaFolderName = active.getDirectoryName()!;
            }
            await this.runFullInitialSyncAfterAccessGrant();
            return {
              connected: true,
              synced: true,
              directoryName: active.getDirectoryName() || cachedName,
            };
          });
        }
        const diag = this.buildDirectoryFailureDiagnostic({
          reasonCode:
            permRes.reason === 'gesture_required'
              ? 'gesture_required'
              : permRes.reason === 'user_cancelled'
                ? 'user_cancelled'
                : 'permission_denied',
          folderName: cachedName || 'Dossier configuré',
          detail: permRes.errorMessage,
        });
        return {
          connected: false,
          directoryName: cachedName,
          reasonCode: diag.reasonCode,
          diagnosticTitle: diag.diagnosticTitle,
          leadMessage: diag.leadMessage,
          errorMessage: diag.diagnosticMessage,
        };
      }

      // Sinon, `pickFsaDirectory` appelle `showDirectoryPicker` SYNCHRONEMENT avant tout `await`.
      const picked = await this.pickFsaDirectory({ mode: 'quick' });
      return { connected: true, synced: true, directoryName: picked.directoryName };
    } catch (err) {
      const errName =
        err && typeof err === 'object' ? String((err as { name?: unknown }).name || '') : '';
      const errMsg = err instanceof Error ? err.message : String(err);
      const isSecurityGesture =
        errName === 'SecurityError' || /user gesture|activation/i.test(errMsg);
      const isAbort = errName === 'AbortError' || /abort|cancel|annul/i.test(errMsg);
      const isNotAllowed = errName === 'NotAllowedError' || /notallowed|denied|refus/i.test(errMsg);
      const diag = this.buildDirectoryFailureDiagnostic({
        reasonCode: isSecurityGesture
          ? 'gesture_required'
          : isAbort
            ? 'user_cancelled'
            : isNotAllowed
              ? 'permission_denied'
              : 'error',
        folderName: lastLinkedFsaFolderName || undefined,
        detail: `${errName ? `${errName}: ` : ''}${errMsg}`,
      });
      return {
        connected: false,
        directoryName: '',
        reasonCode: diag.reasonCode,
        diagnosticTitle: diag.diagnosticTitle,
        leadMessage: diag.leadMessage,
        errorMessage: diag.diagnosticMessage,
      };
    }
  },

  async pickFsaDirectory(persistence?: {
    mode: VaultPersistenceMode;
    masterPin?: string;
  }): Promise<{ directoryName: string }> {
    if (
      persistence?.mode === 'pin' &&
      String(persistence.masterPin ?? '').trim().length < 4 &&
      !storageEngine.vault.hasUnlockedSessionPin()
    ) {
      throw new Error('Le Code PIN maître doit comporter au moins 4 caractères.');
    }

    storageEngine.setDegradedLocalSession(false);
    // 1. Ouvrir IMMÉDIATEMENT le sélecteur système (avant PBKDF2 / IndexedDB) pour préserver
    //    l'activation geste utilisateur sur smartphone Android / Chrome mobile.
    const candidateFsa = storageEngine.createCandidateFsaAdapter();
    const handle = await candidateFsa.pickDirectory();
    lastAuthorizedFsaAdapter = candidateFsa;

    // 2. Sauvegarder les opérations en attente et connecter le dossier avec sablier animé
    return appActivityTracker.trackPromise('connect', 'Connexion au dossier local…', async () => {
      await OfflineDB.flushPendingSaves();
      const previousAdapter = storageEngine.getActiveAdapter();
      const previousConfig = storageEngine.vault.getUnlockedConfig() || { mode: previousAdapter.mode };
      const previousFolderName = lastLinkedFsaFolderName;

      const wasPreviouslyConnectedExternal =
        previousAdapter.isRemoteNetworkAdapter ||
        (previousAdapter instanceof FsaStorageAdapter &&
          previousAdapter.hasLiveDirectoryHandle() &&
          previousAdapter.isSessionAuthorizedReadWrite());

      let fsaFlushRes = { synced: 0, remaining: 0 };
      if (wasPreviouslyConnectedExternal) {
        fsaFlushRes = await storageEngine
          .flushPendingSyncQueue()
          .catch(() => ({ synced: 0, remaining: 1 }));
      }
      const previousLocalBeforeLink = !wasPreviouslyConnectedExternal
        ? await OfflineDB.prepareBeforeInitialDirectoryLink()
        : undefined;
      if (
        wasPreviouslyConnectedExternal &&
        fsaFlushRes.remaining === 0 &&
        !(await OfflineDB.hasOfflineUnsyncedAgendas())
      ) {
        await storageEngine.clearAllPendingQueueItems();
      }

      const nextConfig: StorageVaultConfig = {
        ...(storageEngine.vault.getUnlockedConfig() || {}),
        mode: 'fsa',
      };

      try {
        await storageEngine.configureAdapter(nextConfig, undefined, candidateFsa);
        lastLinkedFsaFolderName = handle.name || 'Dossier local sélectionné';
        await OfflineDB.reloadFromStorageEngine({
          pushLocalIfRemoteEmpty: true,
          previousLocalBeforeLink,
        });
        if (persistence) {
          await storageEngine.vault.saveConfig(nextConfig, persistence.mode, persistence.masterPin);
        }
        lastFsaPickedAndSyncedAtMs = Date.now();
        return { directoryName: lastLinkedFsaFolderName };
      } catch (err) {
        // Restauration propre de l'adaptateur précédent afin de ne jamais laisser le coffre-fort PIN bloqué
        lastLinkedFsaFolderName = previousFolderName;
        lastFsaPickedAndSyncedAtMs = 0;
        lastAuthorizedFsaAdapter =
          previousAdapter instanceof FsaStorageAdapter && previousAdapter.hasLiveDirectoryHandle()
            ? previousAdapter
            : null;
        await storageEngine.configureAdapter(previousConfig, undefined, previousAdapter).catch(() => {});
        if (previousLocalBeforeLink?.length) {
          await OfflineDB.restoreLocalSnapshotAfterFailedLink(previousLocalBeforeLink).catch(() => {});
        }
        throw err;
      }
    });
  },

  async configureMode(
    config: StorageVaultConfig,
    persistence: { mode: VaultPersistenceMode; masterPin?: string }
  ): Promise<{ activeAgendaId: string }> {
    if (
      persistence.mode === 'pin' &&
      String(persistence.masterPin ?? '').trim().length < 4 &&
      !storageEngine.vault.hasUnlockedSessionPin()
    ) {
      throw new Error('Le Code PIN maître doit comporter au moins 4 caractères.');
    }

    if (config.mode === 'php') {
      if (!config.php?.bridgeUrl?.trim() || !config.php?.bearerToken?.trim()) {
        throw new Error('Veuillez renseigner l\'URL de storage_bridge.php et le jeton secret Bearer.');
      }
    } else if (config.mode === 'webdav') {
      if (!config.webdav?.baseUrl?.trim()) {
        throw new Error('Veuillez renseigner l\'URL de base du serveur WebDAV.');
      }
    } else if (config.mode === 'cloud') {
      if (!config.cloud?.accessToken?.trim()) {
        throw new Error('Veuillez renseigner ou obtenir un jeton d\'accès OAuth2 Cloud.');
      }
    }

    // En mode `fsa` (« Dossier PC/Mac »), réutiliser impérativement l'adaptateur déjà autorisé en RAM
    // et vérifier/demander la permission AVANT `flushPendingSaves()` et `PBKDF2` pour conserver le geste utilisateur sur smartphone.
    let fsaAdapterOverride: FsaStorageAdapter | undefined;
    let wasAlreadyActiveAuthorizedFsa = false;
    if (config.mode === 'fsa') {
      const currentActive = storageEngine.getActiveAdapter();
      if (currentActive instanceof FsaStorageAdapter && currentActive.hasLiveDirectoryHandle()) {
        fsaAdapterOverride = currentActive;
        wasAlreadyActiveAuthorizedFsa = currentActive.isSessionAuthorizedReadWrite();
      } else if (lastAuthorizedFsaAdapter && lastAuthorizedFsaAdapter.hasLiveDirectoryHandle()) {
        fsaAdapterOverride = lastAuthorizedFsaAdapter;
      } else {
        fsaAdapterOverride =
          currentActive instanceof FsaStorageAdapter
            ? currentActive
            : storageEngine.createCandidateFsaAdapter();
      }

      if (!fsaAdapterOverride.isSessionAuthorizedReadWrite()) {
        await fsaAdapterOverride.verifyAccessBeforeSave(true);
      }
      lastAuthorizedFsaAdapter = fsaAdapterOverride;
      const dirName = fsaAdapterOverride.getDirectoryName();
      if (dirName) {
        lastLinkedFsaFolderName = dirName;
      }
    }

    return appActivityTracker.trackPromise('connect', 'Activation et connexion du stockage…', async () => {
      await OfflineDB.flushPendingSaves();

      const previousAdapter = storageEngine.getActiveAdapter();
      const wasPreviouslyConnectedExternal =
        previousAdapter.isRemoteNetworkAdapter ||
        (previousAdapter instanceof FsaStorageAdapter &&
          previousAdapter.hasLiveDirectoryHandle() &&
          previousAdapter.isSessionAuthorizedReadWrite());

      let previousLocalBeforeLink: Awaited<
        ReturnType<typeof OfflineDB.prepareBeforeInitialDirectoryLink>
      > | undefined;
      if (!wasAlreadyActiveAuthorizedFsa && config.mode !== 'browser') {
        if (wasPreviouslyConnectedExternal) {
          const flushRes = await storageEngine
            .flushPendingSyncQueue()
            .catch(() => ({ synced: 0, remaining: 1 }));
          if (flushRes.remaining === 0 && !(await OfflineDB.hasOfflineUnsyncedAgendas())) {
            await storageEngine.clearAllPendingQueueItems();
          }
        } else {
          previousLocalBeforeLink = await OfflineDB.prepareBeforeInitialDirectoryLink();
        }
      }

      await storageEngine.configureAdapter(config, persistence, fsaAdapterOverride);

      if (config.googleSheetsClientId !== undefined) {
        await googleSheetsEngine.setClientId(config.googleSheetsClientId);
      }

      // Si le dossier FSA venait tout juste d'être connecté et synchronisé via `pickFsaDirectory()`,
      // refermer la modale instantanément (< 10 ms) sans relancer d'I/O redondantes bloquantes.
      if (wasAlreadyActiveAuthorizedFsa) {
        if (Date.now() - lastFsaPickedAndSyncedAtMs > 4000) {
          void OfflineDB.pullAndMergeFromRemoteStorage({ forceFullCheck: false }).catch(() => {});
        }
        return {
          activeAgendaId: OfflineDB.getActiveAgendaId(),
        };
      }

      const reloaded = await OfflineDB.reloadFromStorageEngine({
        pushLocalIfRemoteEmpty: true,
        previousLocalBeforeLink,
      });
      if (config.mode === 'fsa') {
        lastFsaPickedAndSyncedAtMs = Date.now();
      }
      return {
        activeAgendaId: reloaded.activeAgenda?.agendaId || OfflineDB.getActiveAgendaId(),
      };
    });
  },

  async unlockVaultWithPin(
    pin: string,
    options?: { backgroundSync?: boolean }
  ): Promise<{
    config: StorageVaultConfig | null;
    activeAgendaId: string;
    fsaNeedsRelink?: boolean;
    backgroundSyncPromise?: Promise<{
      activeAgendaId: string;
      fsaNeedsRelink?: boolean;
      syncError?: string;
    }>;
  }> {
    const unlocked = await appActivityTracker.trackPromise(
      'unlock',
      'Déverrouillage du coffre-fort…',
      () => storageEngine.unlockAndActivateSavedVault(pin)
    );
    if (unlocked?.googleSheetsClientId !== undefined) {
      await googleSheetsEngine.setClientId(unlocked.googleSheetsClientId);
    }

    const active = storageEngine.getActiveAdapter();
    if (active instanceof FsaStorageAdapter) {
      const cachedName = await active.peekCachedDirectoryName().catch(() => null);
      if (cachedName) {
        lastLinkedFsaFolderName = cachedName;
      }
    }

    const runPostUnlockReload = async (): Promise<{
      activeAgendaId: string;
      fsaNeedsRelink?: boolean;
      syncError?: string;
    }> =>
      appActivityTracker.trackPromise('sync', 'Synchronisation après déverrouillage…', async () => {
        try {
          if (unlocked?.mode === 'fsa' && active instanceof FsaStorageAdapter) {
            const ready = await active.isReady().catch(() => false);
            const awaitingGesture = !ready && (await active.needsSessionGesturePermission(true).catch(() => false));
            if (!ready && !awaitingGesture) {
              return {
                activeAgendaId: OfflineDB.getActiveAgendaId(),
                fsaNeedsRelink: true,
              };
            }
          }
          if (await OfflineDB.hasOfflineUnsyncedAgendas()) {
            await storageEngine.flushPendingSyncQueue().catch(() => ({ synced: 0, remaining: 0 }));
            await OfflineDB.pullAndMergeFromRemoteStorage({
              forceFullCheck: true,
              bypassPeekCache: true,
            });
            return {
              activeAgendaId: OfflineDB.getActiveAgendaId(),
            };
          }
          const reloaded = await OfflineDB.reloadFromStorageEngine({ pushLocalIfRemoteEmpty: false });
          return {
            activeAgendaId: reloaded.activeAgenda?.agendaId || OfflineDB.getActiveAgendaId(),
          };
        } catch (err) {
          const code = err && typeof err === 'object' ? String((err as { code?: unknown }).code || '') : '';
          if (
            unlocked?.mode === 'fsa' &&
            (code === 'FSA_NO_DIRECTORY_SELECTED' || code === 'FSA_PERMISSION_DENIED')
          ) {
            return {
              activeAgendaId: OfflineDB.getActiveAgendaId(),
              fsaNeedsRelink: true,
            };
          }
          if (options?.backgroundSync) {
            return {
              activeAgendaId: OfflineDB.getActiveAgendaId(),
              syncError: err instanceof Error ? err.message : String(err),
            };
          }
          throw err;
        }
      });

    if (options?.backgroundSync) {
      if (unlocked?.mode === 'fsa' && active instanceof FsaStorageAdapter) {
        const ready = await active.isReady().catch(() => false);
        const awaitingGesture = !ready && (await active.needsSessionGesturePermission(true).catch(() => false));
        if (!ready && !awaitingGesture) {
          const immediateFsaResult = {
            activeAgendaId: OfflineDB.getActiveAgendaId(),
            fsaNeedsRelink: true,
          };
          return {
            config: unlocked,
            activeAgendaId: immediateFsaResult.activeAgendaId,
            fsaNeedsRelink: true,
            backgroundSyncPromise: Promise.resolve(immediateFsaResult),
          };
        }
      }
      const backgroundSyncPromise = runPostUnlockReload();
      return {
        config: unlocked,
        activeAgendaId: OfflineDB.getActiveAgendaId(),
        backgroundSyncPromise,
      };
    }

    const syncRes = await runPostUnlockReload();
    return {
      config: unlocked,
      activeAgendaId: syncRes.activeAgendaId,
      ...(syncRes.fsaNeedsRelink ? { fsaNeedsRelink: true } : {}),
    };
  },

  async lockVaultNow(reason: 'manual' | 'inactivity' = 'manual'): Promise<boolean> {
    await OfflineDB.flushPendingSaves().catch(() => {});
    lastAuthorizedFsaAdapter = null;
    return storageEngine.lockVault(reason);
  },

  getVaultKeyFilename(): string {
    return VAULT_KEY_FILENAME;
  },

  async exportVaultFile(options?: { triggerDownload?: boolean }): Promise<ExportedVaultFileResult> {
    return appActivityTracker.trackPromise('write', 'Exportation de la clé de configuration…', () =>
      storageEngine.exportVaultFile(options)
    );
  },

  async importVaultFile(
    file: File | Blob | string,
    options?: { backgroundSync?: boolean }
  ): Promise<
    ImportedVaultFileResult & {
      fsaNeedsRelink?: boolean;
      backgroundSyncPromise?: Promise<{
        activeAgendaId: string;
        fsaNeedsRelink?: boolean;
        syncError?: string;
      }>;
    }
  > {
    return appActivityTracker.trackPromise('unlock', 'Importation de la clé de configuration…', async () => {
      await OfflineDB.flushPendingSaves().catch(() => {});
      lastAuthorizedFsaAdapter = null;
      const res = await storageEngine.importVaultFile(file);

      if (res.requiresPin || !res.activatedConfig) {
        return res;
      }

    if (res.activatedConfig.googleSheetsClientId !== undefined) {
      await googleSheetsEngine.setClientId(res.activatedConfig.googleSheetsClientId);
    }

    const runQuickImportSync = async (): Promise<{
      activeAgendaId: string;
      fsaNeedsRelink?: boolean;
      syncError?: string;
    }> => {
      try {
        const active = storageEngine.getActiveAdapter();
        if (res.activatedConfig?.mode === 'fsa' && active instanceof FsaStorageAdapter) {
          const ready = await active.isReady().catch(() => false);
          const awaitingGesture = !ready && (await active.needsSessionGesturePermission(true).catch(() => false));
          if (!ready && !awaitingGesture) {
            return {
              activeAgendaId: OfflineDB.getActiveAgendaId(),
              fsaNeedsRelink: true,
            };
          }
        }
        const reloaded = await OfflineDB.reloadFromStorageEngine({ pushLocalIfRemoteEmpty: true });
        return {
          activeAgendaId: reloaded.activeAgenda?.agendaId || OfflineDB.getActiveAgendaId(),
        };
      } catch (err) {
        const code = err && typeof err === 'object' ? String((err as { code?: unknown }).code || '') : '';
        if (
          res.activatedConfig?.mode === 'fsa' &&
          (code === 'FSA_NO_DIRECTORY_SELECTED' || code === 'FSA_PERMISSION_DENIED')
        ) {
          return {
            activeAgendaId: OfflineDB.getActiveAgendaId(),
            fsaNeedsRelink: true,
          };
        }
        if (options?.backgroundSync) {
          return {
            activeAgendaId: OfflineDB.getActiveAgendaId(),
            syncError: err instanceof Error ? err.message : String(err),
          };
        }
        throw err;
      }
    };

    if (options?.backgroundSync) {
      const active = storageEngine.getActiveAdapter();
      if (res.activatedConfig.mode === 'fsa' && active instanceof FsaStorageAdapter) {
        const ready = await active.isReady().catch(() => false);
        const awaitingGesture = !ready && (await active.needsSessionGesturePermission(true).catch(() => false));
        if (!ready && !awaitingGesture) {
          const immediateFsa = {
            activeAgendaId: OfflineDB.getActiveAgendaId(),
            fsaNeedsRelink: true,
          };
          return {
            ...res,
            fsaNeedsRelink: true,
            backgroundSyncPromise: Promise.resolve(immediateFsa),
          };
        }
      }
      return {
        ...res,
        backgroundSyncPromise: runQuickImportSync(),
      };
    }

      const syncRes = await runQuickImportSync();
      return {
        ...res,
        ...(syncRes.fsaNeedsRelink ? { fsaNeedsRelink: true } : {}),
      };
    });
  },

  async resetVault(options?: { clearLocalMirror?: boolean }): Promise<void> {
    const clearMirror = Boolean(options?.clearLocalMirror);
    await storageEngine.resetVault({ clearLocalMirror: clearMirror });
    lastLinkedFsaFolderName = '';
    lastAuthorizedFsaAdapter = null;
    if (clearMirror) {
      OfflineDB.clearInMemoryCacheForReset();
      return;
    }
    await OfflineDB.reloadFromStorageEngine({ pushLocalIfRemoteEmpty: true });
  },

  getGoogleDriveConnectionState(): {
    connected: boolean;
    profileId: string;
    accountEmail: string | null;
    accountDisplayName: string | null;
    rootFolderName: string;
    lastSyncedAt: string | null;
    badgeCode: string;
    badgeColor: SyncBadgeColor;
    badgeLabel: string;
    online: boolean;
    syncing: boolean;
    pendingCount: number;
    authRenewalRequired: boolean;
    errorDiagnostic: string | null;
    defaultClientId: string;
    builtInGoogleAuthAvailable: boolean;
  } {
    const st = storageEngine.getStatus();
    const meta = storageEngine.getGoogleDriveSessionMeta();
    const activeAdapter = storageEngine.getActiveAdapter();
    const activeCloudProvider =
      activeAdapter instanceof CloudRestStorageAdapter
        ? activeAdapter.getCloudConfigSnapshot().provider
        : null;
    const unlockedCloud = storageEngine.vault.getUnlockedConfig()?.cloud;
    const isGdriveActive =
      st.mode === 'cloud' &&
      (activeCloudProvider
        ? activeCloudProvider === 'gdrive'
        : !unlockedCloud || unlockedCloud.provider === 'gdrive');
    const accountEmail =
      (isGdriveActive ? st.connectedAccountEmail : null) ||
      meta?.accountEmail ||
      (unlockedCloud?.provider === 'gdrive' ? unlockedCloud.accountEmail : null) ||
      null;
    const accountDisplayName =
      (isGdriveActive ? st.connectedAccountName : null) ||
      meta?.accountDisplayName ||
      (unlockedCloud?.provider === 'gdrive' ? unlockedCloud.accountDisplayName : null) ||
      null;
    const rootFolderName =
      (isGdriveActive ? st.targetFolderName : null) ||
      meta?.rootFolderName ||
      (unlockedCloud?.provider === 'gdrive' ? unlockedCloud.rootFolderName : null) ||
      DEFAULT_PERSONAL_GDRIVE_FOLDER;
    const errorDiagnostic =
      isGdriveActive && st.authRenewalRequired
        ? st.authRenewalMessage || st.badgeLabel
        : isGdriveActive
          ? st.lastError || null
          : meta?.lastAuthError || null;

    return {
      connected: Boolean(isGdriveActive),
      profileId: st.activeProfileId || storageEngine.getActiveUserProfileId(),
      accountEmail,
      accountDisplayName,
      rootFolderName,
      lastSyncedAt: (isGdriveActive ? st.lastSyncedAt : null) || meta?.lastSyncedAt || null,
      badgeCode: st.badgeCode,
      badgeColor: st.badgeColor,
      badgeLabel: st.badgeLabel,
      online: st.online,
      syncing: st.syncing,
      pendingCount: st.pendingCount,
      authRenewalRequired: Boolean(isGdriveActive && st.authRenewalRequired),
      errorDiagnostic,
      defaultClientId:
        meta?.clientId ||
        (unlockedCloud?.provider === 'gdrive' ? unlockedCloud.clientId : undefined) ||
        getConfiguredGoogleDriveClientId() ||
        getBuiltInGoogleOAuthClientId(),
      builtInGoogleAuthAvailable: isBuiltInGoogleWorkspaceAuthAvailable(),
    };
  },

  getOneDriveConnectionState(): {
    connected: boolean;
    profileId: string;
    accountEmail: string | null;
    accountDisplayName: string | null;
    rootFolderName: string;
    isSharedFolder: boolean;
    lastSyncedAt: string | null;
    badgeCode: string;
    badgeColor: SyncBadgeColor;
    badgeLabel: string;
    online: boolean;
    syncing: boolean;
    pendingCount: number;
    hasRefreshToken: boolean;
    authRenewalRequired: boolean;
    errorDiagnostic: string | null;
    defaultClientId: string;
  } {
    const st = storageEngine.getStatus();
    const meta = storageEngine.getOneDriveSessionMeta();
    const activeAdapter = storageEngine.getActiveAdapter();
    const activeCloudSnap =
      activeAdapter instanceof CloudRestStorageAdapter
        ? activeAdapter.getCloudConfigSnapshot()
        : null;
    const unlockedCloud = storageEngine.vault.getUnlockedConfig()?.cloud;
    const isOneDriveActive =
      st.mode === 'cloud' &&
      (activeCloudSnap
        ? activeCloudSnap.provider === 'onedrive'
        : unlockedCloud?.provider === 'onedrive');
    const accountEmail =
      (isOneDriveActive ? st.connectedAccountEmail : null) ||
      meta?.accountEmail ||
      (unlockedCloud?.provider === 'onedrive' ? unlockedCloud.accountEmail : null) ||
      null;
    const accountDisplayName =
      (isOneDriveActive ? st.connectedAccountName : null) ||
      meta?.accountDisplayName ||
      (unlockedCloud?.provider === 'onedrive' ? unlockedCloud.accountDisplayName : null) ||
      null;
    const rootFolderName =
      (isOneDriveActive ? st.targetFolderName : null) ||
      meta?.rootFolderName ||
      (unlockedCloud?.provider === 'onedrive' ? unlockedCloud.rootFolderName : null) ||
      DEFAULT_PERSONAL_ONEDRIVE_FOLDER;
    const resolvedTarget =
      (activeAdapter instanceof CloudRestStorageAdapter && isOneDriveActive
        ? activeAdapter.getCachedOneDriveRootTarget()
        : null) ??
      meta?.cachedRootTarget ??
      (unlockedCloud?.provider === 'onedrive'
        ? unlockedCloud.cachedOneDriveRootTarget ?? null
        : null);
    const isSharedFolder = Boolean(
      resolvedTarget && resolvedTarget.kind === 'driveItem' && resolvedTarget.isShared
    );
    const errorDiagnostic =
      isOneDriveActive && st.authRenewalRequired
        ? st.authRenewalMessage || st.badgeLabel
        : isOneDriveActive
          ? st.lastError || null
          : meta?.lastAuthError || null;

    return {
      connected: Boolean(isOneDriveActive),
      profileId: st.activeProfileId || storageEngine.getActiveUserProfileId(),
      accountEmail,
      accountDisplayName,
      rootFolderName,
      isSharedFolder,
      lastSyncedAt: (isOneDriveActive ? st.lastSyncedAt : null) || meta?.lastSyncedAt || null,
      badgeCode: st.badgeCode,
      badgeColor: st.badgeColor,
      badgeLabel: st.badgeLabel,
      online: st.online,
      syncing: st.syncing,
      pendingCount: st.pendingCount,
      hasRefreshToken: Boolean(
        meta?.hasRefreshToken ||
          (isOneDriveActive && activeCloudSnap?.refreshToken) ||
          (unlockedCloud?.provider === 'onedrive' && unlockedCloud.refreshToken)
      ),
      authRenewalRequired: Boolean(isOneDriveActive && st.authRenewalRequired),
      errorDiagnostic,
      defaultClientId:
        meta?.clientId ||
        (unlockedCloud?.provider === 'onedrive'
          ? unlockedCloud.oneDriveClientId || unlockedCloud.clientId
          : undefined) ||
        getConfiguredOneDriveClientId(),
    };
  },

  isBuiltInGoogleAuthAvailable(): boolean {
    return isBuiltInGoogleWorkspaceAuthAvailable();
  },

  initBuiltInGoogleAuth(
    onAuthSuccess?: (user: { email: string | null; displayName: string | null; uid: string }, token: string) => void,
    onAuthFailure?: () => void
  ): () => void {
    return initGoogleWorkspaceAuth(onAuthSuccess, onAuthFailure);
  },

  async signInWithBuiltInGooglePopup(options?: {
    loginHintEmail?: string;
    isReconnect?: boolean;
    forceAccountSelection?: boolean;
  }): Promise<GoogleWorkspaceSignInResult> {
    return signInWithGoogleWorkspacePopup(options);
  },

  async openInteractiveGoogleDriveOAuth(params: {
    clientId: string;
    loginHintEmail?: string;
    isReconnect?: boolean;
    forceAccountSelection?: boolean;
    profileId?: string;
    rootFolderName?: string;
  }): Promise<GoogleDriveOAuthFlowResult> {
    return storageEngine.openInteractiveGoogleDriveOAuth(params);
  },

  async tryProactiveCloudTokenRenewal(): Promise<boolean> {
    return storageEngine.tryProactiveCloudTokenRenewal();
  },

  async consumePendingGoogleDriveOAuthRedirect(): Promise<{
    connected: boolean;
    sessionMeta: GoogleDriveProfileSessionMeta | null;
    activeAgendaId: string;
  }> {
    const meta = await storageEngine.consumePendingGoogleDriveOAuthRedirect();
    if (!meta) {
      return {
        connected: false,
        sessionMeta: null,
        activeAgendaId: OfflineDB.getActiveAgendaId(),
      };
    }
    if (await OfflineDB.hasOfflineUnsyncedAgendas()) {
      await storageEngine.flushPendingSyncQueue().catch(() => ({ synced: 0, remaining: 0 }));
    }
    const reloaded = await OfflineDB.reloadFromStorageEngine({ pushLocalIfRemoteEmpty: true });
    return {
      connected: true,
      sessionMeta: meta,
      activeAgendaId: reloaded.activeAgenda?.agendaId || OfflineDB.getActiveAgendaId(),
    };
  },

  async connectGoogleDriveAccount(params: {
    accessToken: string;
    refreshToken?: string;
    tokenExpiresAt?: number;
    clientId?: string;
    rootFolderName?: string;
    profileId?: string;
    persistence?: { mode: VaultPersistenceMode; masterPin?: string };
    fallbackIdentity?: Partial<GoogleDriveAccountIdentity>;
  }): Promise<{
    sessionMeta: GoogleDriveProfileSessionMeta;
    switchedProfile: boolean;
    activeAgendaId: string;
  }> {
    if (
      params.persistence?.mode === 'pin' &&
      String(params.persistence.masterPin ?? '').trim().length < 4 &&
      !storageEngine.vault.hasUnlockedSessionPin()
    ) {
      throw new Error('Le Code PIN maître doit comporter au moins 4 caractères.');
    }

    return appActivityTracker.trackPromise('connect', 'Connexion au compte Google Drive…', async () => {
      await OfflineDB.flushPendingSaves();
      const previousAdapter = storageEngine.getActiveAdapter();
      const wasPreviouslyExternal =
        previousAdapter.isRemoteNetworkAdapter ||
        (previousAdapter instanceof FsaStorageAdapter && storageEngine.isFsaDirectoryAuthorized());

      const previousLocalBeforeLink = !wasPreviouslyExternal
        ? await OfflineDB.prepareBeforeInitialDirectoryLink()
        : undefined;

      const { sessionMeta, switchedProfile } = await storageEngine.connectGoogleDriveAccount({
        ...params,
        persistence: params.persistence ?? { mode: 'quick' },
      });

      if (switchedProfile) {
        // Isolation stricte : ne jamais pousser les agendas en mémoire d'un utilisateur A vers le Drive d'un utilisateur B
        OfflineDB.clearInMemoryCacheForReset();
        const reloadedIsolated = await OfflineDB.reloadFromStorageEngine({
          pushLocalIfRemoteEmpty: false,
        });
        return {
          sessionMeta,
          switchedProfile: true,
          activeAgendaId: reloadedIsolated.activeAgenda?.agendaId || OfflineDB.getActiveAgendaId(),
        };
      }

      if (await OfflineDB.hasOfflineUnsyncedAgendas()) {
        await storageEngine.flushPendingSyncQueue().catch(() => ({ synced: 0, remaining: 0 }));
      }
      const reloaded = await OfflineDB.reloadFromStorageEngine({
        pushLocalIfRemoteEmpty: true,
        previousLocalBeforeLink,
      });
      return {
        sessionMeta,
        switchedProfile: false,
        activeAgendaId: reloaded.activeAgenda?.agendaId || OfflineDB.getActiveAgendaId(),
      };
    });
  },

  async reconnectGoogleDriveAccount(params: {
    accessToken: string;
    refreshToken?: string;
    tokenExpiresAt?: number;
    persistence?: { mode: VaultPersistenceMode; masterPin?: string };
  }): Promise<{
    sessionMeta: GoogleDriveProfileSessionMeta;
    synced: number;
    remaining: number;
    activeAgendaId: string;
  }> {
    return appActivityTracker.trackPromise('connect', 'Reconnexion Google Drive et synchronisation…', async () => {
      await OfflineDB.flushPendingSaves();
      const sessionMeta = await storageEngine.reconnectGoogleDriveAccount({
        ...params,
        persistence: params.persistence ?? { mode: 'quick' },
      });
      const queueRes = await storageEngine.flushPendingSyncQueue();
      await OfflineDB.pullAndMergeFromRemoteStorage({
        forceFullCheck: true,
        bypassPeekCache: true,
      });
      if (queueRes.remaining === 0) {
        OfflineDB.clearSaveError();
      }
      return {
        sessionMeta,
        synced: queueRes.synced,
        remaining: queueRes.remaining,
        activeAgendaId: OfflineDB.getActiveAgendaId(),
      };
    });
  },

  async disconnectGoogleDriveAccount(): Promise<{
    revokedOnline: boolean;
    preservedProfileId: string;
    activeAgendaId: string;
  }> {
    return appActivityTracker.trackPromise('write', 'Déconnexion du compte Google Drive…', async () => {
      await OfflineDB.flushPendingSaves();
      const res = await storageEngine.disconnectGoogleDriveAccount();
      return {
        ...res,
        activeAgendaId: OfflineDB.getActiveAgendaId(),
      };
    });
  },

  async switchStorageUserProfile(profileId: string): Promise<{
    profileId: string;
    restoredCloudSession: boolean;
    restoredProvider?: CloudProviderKind | null;
    sessionMeta: GoogleDriveProfileSessionMeta | null;
    oneDriveSessionMeta: OneDriveProfileSessionMeta | null;
    activeAgendaId: string;
  }> {
    return appActivityTracker.trackPromise('connect', 'Changement de profil utilisateur…', async () => {
      await OfflineDB.flushPendingSaves();
      const switched = await storageEngine.switchUserProfile(profileId);
      OfflineDB.clearInMemoryCacheForReset();
      const reloaded = await OfflineDB.reloadFromStorageEngine({
        pushLocalIfRemoteEmpty: false,
      });
      return {
        ...switched,
        activeAgendaId: reloaded.activeAgenda?.agendaId || OfflineDB.getActiveAgendaId(),
      };
    });
  },

  async openInteractiveOneDriveOAuth(params: {
    clientId?: string;
    loginHintEmail?: string;
    isReconnect?: boolean;
    forceAccountSelection?: boolean;
    profileId?: string;
    rootFolderName?: string;
  }): Promise<OneDriveOAuthFlowResult> {
    return storageEngine.openInteractiveOneDriveOAuth(params);
  },

  async consumePendingOneDriveOAuthRedirectIfAny(): Promise<{
    connected: boolean;
    sessionMeta: OneDriveProfileSessionMeta | null;
    activeAgendaId: string;
  }> {
    const meta = await storageEngine.consumePendingOneDriveOAuthRedirectIfAny();
    if (!meta) {
      return {
        connected: false,
        sessionMeta: null,
        activeAgendaId: OfflineDB.getActiveAgendaId(),
      };
    }
    if (await OfflineDB.hasOfflineUnsyncedAgendas()) {
      await storageEngine.flushPendingSyncQueue().catch(() => ({ synced: 0, remaining: 0 }));
    }
    const reloaded = await OfflineDB.reloadFromStorageEngine({ pushLocalIfRemoteEmpty: true });
    return {
      connected: true,
      sessionMeta: meta,
      activeAgendaId: reloaded.activeAgenda?.agendaId || OfflineDB.getActiveAgendaId(),
    };
  },

  async connectPersonalOneDrive(params: {
    accessToken: string;
    refreshToken?: string;
    tokenExpiresAt?: number;
    clientId?: string;
    rootFolderName?: string;
    profileId?: string;
    persistence?: { mode: VaultPersistenceMode; masterPin?: string };
    fallbackIdentity?: Partial<OneDriveAccountIdentity>;
  }): Promise<{
    sessionMeta: OneDriveProfileSessionMeta;
    switchedProfile: boolean;
    activeAgendaId: string;
  }> {
    if (
      params.persistence?.mode === 'pin' &&
      String(params.persistence.masterPin ?? '').trim().length < 4 &&
      !storageEngine.vault.hasUnlockedSessionPin()
    ) {
      throw new Error('Le Code PIN maître doit comporter au moins 4 caractères.');
    }

    return appActivityTracker.trackPromise('connect', 'Connexion au compte Microsoft OneDrive…', async () => {
      await OfflineDB.flushPendingSaves();
      const previousAdapter = storageEngine.getActiveAdapter();
      const wasPreviouslyExternal =
        previousAdapter.isRemoteNetworkAdapter ||
        (previousAdapter instanceof FsaStorageAdapter && storageEngine.isFsaDirectoryAuthorized());

      const previousLocalBeforeLink = !wasPreviouslyExternal
        ? await OfflineDB.prepareBeforeInitialDirectoryLink()
        : undefined;

      const { sessionMeta, switchedProfile } = await storageEngine.connectPersonalOneDrive({
        ...params,
        persistence: params.persistence ?? { mode: 'quick' },
      });

      if (switchedProfile) {
        OfflineDB.clearInMemoryCacheForReset();
        const reloadedIsolated = await OfflineDB.reloadFromStorageEngine({
          pushLocalIfRemoteEmpty: false,
        });
        return {
          sessionMeta,
          switchedProfile: true,
          activeAgendaId: reloadedIsolated.activeAgenda?.agendaId || OfflineDB.getActiveAgendaId(),
        };
      }

      if (await OfflineDB.hasOfflineUnsyncedAgendas()) {
        await storageEngine.flushPendingSyncQueue().catch(() => ({ synced: 0, remaining: 0 }));
      }
      const reloaded = await OfflineDB.reloadFromStorageEngine({
        pushLocalIfRemoteEmpty: true,
        previousLocalBeforeLink,
      });
      return {
        sessionMeta,
        switchedProfile: false,
        activeAgendaId: reloaded.activeAgenda?.agendaId || OfflineDB.getActiveAgendaId(),
      };
    });
  },

  async reconnectPersonalOneDrive(params: {
    accessToken: string;
    refreshToken?: string;
    tokenExpiresAt?: number;
    persistence?: { mode: VaultPersistenceMode; masterPin?: string };
  }): Promise<{
    sessionMeta: OneDriveProfileSessionMeta;
    synced: number;
    remaining: number;
    activeAgendaId: string;
  }> {
    return appActivityTracker.trackPromise('connect', 'Reconnexion Microsoft OneDrive et synchronisation…', async () => {
      await OfflineDB.flushPendingSaves();
      const sessionMeta = await storageEngine.reconnectPersonalOneDrive({
        ...params,
        persistence: params.persistence ?? { mode: 'quick' },
      });
      const queueRes = await storageEngine.flushPendingSyncQueue();
      await OfflineDB.pullAndMergeFromRemoteStorage({
        forceFullCheck: true,
        bypassPeekCache: true,
      });
      if (queueRes.remaining === 0) {
        OfflineDB.clearSaveError();
      }
      return {
        sessionMeta,
        synced: queueRes.synced,
        remaining: queueRes.remaining,
        activeAgendaId: OfflineDB.getActiveAgendaId(),
      };
    });
  },

  async disconnectPersonalOneDrive(): Promise<{
    preservedProfileId: string;
    activeAgendaId: string;
  }> {
    return appActivityTracker.trackPromise('write', 'Déconnexion du compte Microsoft OneDrive…', async () => {
      await OfflineDB.flushPendingSaves();
      const res = await storageEngine.disconnectPersonalOneDrive();
      return {
        ...res,
        activeAgendaId: OfflineDB.getActiveAgendaId(),
      };
    });
  },

  async switchOneDriveProfile(profileId: string): Promise<{
    profileId: string;
    restoredCloudSession: boolean;
    sessionMeta: OneDriveProfileSessionMeta | null;
    activeAgendaId: string;
  }> {
    return appActivityTracker.trackPromise('connect', 'Changement de profil Microsoft OneDrive…', async () => {
      await OfflineDB.flushPendingSaves();
      const switched = await storageEngine.switchOneDriveProfile(profileId);
      OfflineDB.clearInMemoryCacheForReset();
      const reloaded = await OfflineDB.reloadFromStorageEngine({
        pushLocalIfRemoteEmpty: false,
      });
      return {
        ...switched,
        activeAgendaId: reloaded.activeAgenda?.agendaId || OfflineDB.getActiveAgendaId(),
      };
    });
  },

  async activateSavedCloudProvider(
    provider: CloudProviderKind,
    profileId?: string,
    persistence?: { mode: VaultPersistenceMode; masterPin?: string }
  ): Promise<{
    activated: boolean;
    activeAgendaId: string;
  }> {
    const label = provider === 'onedrive' ? 'Microsoft OneDrive' : 'Google Drive';
    return appActivityTracker.trackPromise('connect', `Activation de ${label}…`, async () => {
      await OfflineDB.flushPendingSaves();
      const activated = await storageEngine.activateSavedCloudProvider(
        provider,
        profileId,
        persistence ?? { mode: 'quick' }
      );
      if (!activated) {
        return {
          activated: false,
          activeAgendaId: OfflineDB.getActiveAgendaId(),
        };
      }
      if (await OfflineDB.hasOfflineUnsyncedAgendas()) {
        await storageEngine.flushPendingSyncQueue().catch(() => ({ synced: 0, remaining: 0 }));
      }
      const reloaded = await OfflineDB.reloadFromStorageEngine({ pushLocalIfRemoteEmpty: true });
      return {
        activated: true,
        activeAgendaId: reloaded.activeAgenda?.agendaId || OfflineDB.getActiveAgendaId(),
      };
    });
  },

  async writeDirectExportFileToConnectedStorage(
    filename: string,
    content: string | Uint8Array
  ): Promise<{ written: boolean; targetLabel: string; savedFilename: string }> {
    if (FsaStorageAdapter.isBrowserUserActivationActive()) {
      void this.prepareFsaUserGestureIfActive({ forceManual: true });
    }
    const safeLeafName =
      String(filename || 'export.csv')
        .split(/[/\\]/)
        .pop()
        ?.replace(/[\x00-\x1f\x7f:*?"<>|]+/g, '_')
        .trim() || 'export.csv';

    const active = storageEngine.getActiveAdapter();
    if (active instanceof FsaStorageAdapter && storageEngine.isFsaDirectoryAuthorized()) {
      const dirHandle = active.getActiveDirectoryHandle() as unknown as FileSystemDirectoryHandle | null;
      if (!dirHandle) {
        throw new Error('Aucun répertoire local ou virtuel autorisé.');
      }
      if (safeLeafName.toLowerCase().endsWith('.csv')) {
        await writeSafCompatibleCsvFile(dirHandle, safeLeafName, content);
      } else {
        await writeSafCompatibleDirectoryFile(dirHandle, safeLeafName, content);
      }
      return {
        written: true,
        targetLabel: dirHandle.name || lastLinkedFsaFolderName || 'dossier connecté',
        savedFilename: safeLeafName,
      };
    }

    if (active.isRemoteNetworkAdapter) {
      const normalizedPayload =
        typeof content === 'string' && safeLeafName.toLowerCase().endsWith('.csv') && !content.startsWith('\uFEFF')
          ? `\uFEFF${content}`
          : content;
      const zipBytes = buildStoredZipArchive([{ name: safeLeafName, data: normalizedPayload }]);
      const archiveName = normalizeBackupZipArchiveFilename(safeLeafName, {
        format: 'csv',
        isGlobal: false,
      });
      await storageEngine.saveBackupZip(zipBytes, archiveName);
      return {
        written: true,
        targetLabel: '/backups/',
        savedFilename: archiveName,
      };
    }

    throw new Error(
      'Aucun répertoire virtuel ni serveur connecté. Connectez un dossier synchronisé avant d’utiliser cette destination.'
    );
  },
};
