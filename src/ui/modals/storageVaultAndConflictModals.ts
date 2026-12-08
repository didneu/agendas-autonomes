/**
 * @file src/ui/modals/storageVaultAndConflictModals.ts
 * @description Modale Stockage, Hébergement & Sécurité articulée sur les 3 pôles
 * (Connexion / Coffre-fort AES-GCM / Synchronisation), déverrouillage PIN, arbitrage de conflit
 * à 4 choix et modale d'information de révision.
 */

import {
  DEFAULT_INITIAL_AGENDA_NAME,
  readFsaFullPathHint,
  writeFsaFullPathHint,
  type GranularSyncConflictItem,
  type SyncConflictResolutionChoice,
} from '../../logic.ts';

import {
  AppState,
  getUiCoreCallbacks,
  isLongPressSuppressingClick,
  registerUiCoreCallbacks,
  renderPersistentInlineError,
  showToast,
  syncRefTablesAndElements,
} from '../core/appStateStore.ts';
import { clayIconSvg } from '../core/clay3dIcons.ts';

import {
  reloadActiveAgendaFromOfflineDB,
  saveStateToStorage,
} from '../core/persistenceAndSyncUi.ts';

import { setupRevisionNoticeUI } from '../core/themeAndTypographyUi.ts';
import { restorePendingFormDraftsAfterBoot } from '../core/formDraftPersistenceUi.ts';
import { updateGoogleSheetsAuthUI } from '../core/printAndSpreadsheetUi.ts';
import {
  closeModal,
  openConfirmDeleteModal,
  openModal,
  registerModalCloseHook,
} from './modalManager.ts';

export { setupRevisionNoticeUI };

let storageVaultEventsBound = false;
let activeSelectedStorageTab: 'fsa' | 'cloud' | 'onedrive' = 'fsa';

const ONEDRIVE_CLIENT_ID_LS_KEY = 'mes_agendas_onedrive_client_id_v1';

function readLocalOneDriveClientId(): string {
  try {
    if (typeof localStorage === 'undefined') return '';
    return String(localStorage.getItem(ONEDRIVE_CLIENT_ID_LS_KEY) || '').trim();
  } catch {
    return '';
  }
}

function writeLocalOneDriveClientId(value: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const clean = String(value || '').trim();
    if (clean) {
      localStorage.setItem(ONEDRIVE_CLIENT_ID_LS_KEY, clean);
    } else {
      localStorage.removeItem(ONEDRIVE_CLIENT_ID_LS_KEY);
    }
  } catch {
    // Ignorer quota/mode privé
  }
}

function computeLiveOneDriveRedirectUri(): string {
  try {
    if (typeof window === 'undefined' || !window.location) return '';
    return `${window.location.origin}${window.location.pathname || '/'}`;
  } catch {
    return '';
  }
}

export function enforceLockedUntestedOptionsUI(): void {
  if (typeof document === 'undefined') return;
  const lockedContainers = document.querySelectorAll<HTMLElement>(
    '#storage-mode-panel-browser, #storage-mode-panel-php, #storage-mode-panel-webdav, #storage-vault-frame-2, [data-menu-container="main-menu-future"]'
  );
  lockedContainers.forEach((container) => {
    container.classList.add('is-untested-option-locked');
    container.setAttribute('aria-disabled', 'true');
    container
      .querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLButtonElement | HTMLTextAreaElement>(
        'input, select, button, textarea'
      )
      .forEach((ctrl) => {
        ctrl.disabled = true;
        ctrl.setAttribute('aria-disabled', 'true');
      });
  });

  ['browser', 'php', 'webdav'].forEach((m) => {
    const tabBtn = document.querySelector<HTMLButtonElement>(
      `.storage-mode-tab-btn[data-storage-mode-tab="${m}"]`
    );
    if (tabBtn) {
      tabBtn.disabled = true;
      tabBtn.setAttribute('aria-disabled', 'true');
      tabBtn.classList.add('is-untested-option-locked');
    }
  });

  ['cloud', 'onedrive'].forEach((unlockedTab) => {
    const tabBtn = document.querySelector<HTMLButtonElement>(
      `.storage-mode-tab-btn[data-storage-mode-tab="${unlockedTab}"]`
    );
    if (tabBtn) {
      tabBtn.disabled = false;
      tabBtn.removeAttribute('aria-disabled');
      tabBtn.classList.remove('is-untested-option-locked');
    }
  });

  ['btn-header-vault-lock', 'menu-btn-export-gsheet', 'menu-btn-import-gsheet'].forEach((id) => {
    const btn = document.getElementById(id) as HTMLButtonElement | null;
    if (btn) {
      btn.disabled = true;
      btn.setAttribute('aria-disabled', 'true');
      btn.classList.add('is-untested-option-locked');
    }
  });

  document.querySelectorAll<HTMLButtonElement>('[data-future-feature]').forEach((btn) => {
    btn.disabled = true;
    btn.setAttribute('aria-disabled', 'true');
    btn.classList.add('is-untested-option-locked');
  });
}

export function selectStorageModeTabUI(mode?: string): void {
  if (typeof document === 'undefined') return;
  const resolvedTab: 'fsa' | 'cloud' | 'onedrive' =
    mode === 'onedrive' ? 'onedrive' : mode === 'cloud' ? 'cloud' : 'fsa';
  activeSelectedStorageTab = resolvedTab;
  document.querySelectorAll<HTMLElement>('.storage-mode-tab-btn').forEach((btn) => {
    const tabMode = btn.getAttribute('data-storage-mode-tab');
    const isSelected = tabMode === resolvedTab;
    btn.classList.toggle('btn-primary', isSelected);
    btn.classList.toggle('btn-secondary', !isSelected);
    btn.setAttribute('aria-selected', isSelected ? 'true' : 'false');
  });
  ['browser', 'fsa', 'php', 'webdav', 'cloud', 'onedrive'].forEach((m) => {
    const panel = document.getElementById(`storage-mode-panel-${m}`) as HTMLElement | null;
    if (panel) panel.style.display = m === resolvedTab ? 'block' : 'none';
  });
  const redirectDisplay = document.getElementById('onedrive-redirect-uri-display');
  if (redirectDisplay) {
    redirectDisplay.textContent = computeLiveOneDriveRedirectUri();
  }
  enforceLockedUntestedOptionsUI();
  const resEl = document.getElementById('storage-test-conn-result') as HTMLElement | null;
  if (resEl && resEl.dataset.persistentError !== '1') {
    resEl.style.display = 'none';
  }
}

export function buildStorageConfigFromModalInputs(): {
  mode: 'fsa' | 'cloud';
  cloud?: {
    provider: 'gdrive' | 'onedrive';
    rootFolderName: string;
    clientId?: string;
    oneDriveClientId?: string;
    accessToken: string;
    profileId?: string;
  };
} {
  if (activeSelectedStorageTab === 'onedrive' && typeof document !== 'undefined') {
    const folderInp = document.getElementById('storage-onedrive-folder-input') as HTMLInputElement | null;
    const clientInp = document.getElementById('storage-onedrive-client-id-input') as HTMLInputElement | null;
    const tokenInp = document.getElementById('storage-onedrive-token-input') as HTMLInputElement | null;
    const profileInp = document.getElementById('storage-onedrive-profile-id-input') as HTMLInputElement | null;
    const rawFolder = (folderInp?.value || 'Mes-agendas_autonomes').trim();
    const isUrl = /^https?:\/\//i.test(rawFolder);
    const rootFolderName =
      (isUrl ? rawFolder : rawFolder.replace(/^\/+|\/+$/g, '')) || 'Mes-agendas_autonomes';
    const clientId = (clientInp?.value || readLocalOneDriveClientId()).trim();
    const accessToken = (tokenInp?.value || '').trim();
    const profileId = (profileInp?.value || 'default').trim() || 'default';
    return {
      mode: 'cloud',
      cloud: {
        provider: 'onedrive',
        rootFolderName,
        ...(clientId ? { clientId, oneDriveClientId: clientId } : {}),
        accessToken,
        profileId,
      },
    };
  }
  if (activeSelectedStorageTab === 'cloud' && typeof document !== 'undefined') {
    const folderInp = document.getElementById('storage-cloud-folder-input') as HTMLInputElement | null;
    const clientInp = document.getElementById('storage-cloud-client-id-input') as HTMLInputElement | null;
    const tokenInp = document.getElementById('storage-cloud-token-input') as HTMLInputElement | null;
    const profileInp = document.getElementById('storage-cloud-profile-id-input') as HTMLInputElement | null;
    const rootFolderName = (folderInp?.value || 'Mes-agendas_autonomes').trim().replace(/^\/+|\/+$/g, '') || 'Mes-agendas_autonomes';
    const clientId = (clientInp?.value || '').trim();
    const accessToken = (tokenInp?.value || '').trim();
    const profileId = (profileInp?.value || 'default').trim() || 'default';
    return {
      mode: 'cloud',
      cloud: {
        provider: 'gdrive',
        rootFolderName,
        ...(clientId ? { clientId } : {}),
        accessToken,
        profileId,
      },
    };
  }
  return { mode: 'fsa' };
}

export function getSelectedVaultPersistenceOptions(): { mode: 'quick'; masterPin: string } {
  return { mode: 'quick', masterPin: '' };
}

export function syncVaultPersistenceControlsUI(): void {
  if (typeof document === 'undefined') return;
  const pinBox = document.getElementById('storage-vault-pin-box') as HTMLElement | null;
  if (pinBox) pinBox.style.display = 'none';
  enforceLockedUntestedOptionsUI();
}

export function updateStorageSecurityUI(statusOverride?: any): void {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  win?.PWAManager?.updateHeaderSyncBadge?.(statusOverride);
  if (!win?.StandaloneStorage || typeof document === 'undefined') return;

  const st = statusOverride || win.StandaloneStorage.getStatus();
  const modeLabels = win.StandaloneStorage.STORAGE_MODE_LABELS || {};
  const activeBadgeEl = document.getElementById('storage-active-mode-badge');
  const summaryEl = document.getElementById('storage-active-summary-text') as HTMLElement | null;
  const fsaLabelEl = document.getElementById('storage-fsa-folder-label');
  const headerLockBtn = document.getElementById('btn-header-vault-lock') as HTMLButtonElement | null;
  const headerAuthBtn = document.getElementById('btn-header-auth');
  const restoreAuthBtn = document.getElementById('btn-restore-storage-auth');
  const authBannerEl = document.getElementById('auth-renewal-banner');
  const authBannerTextEl = document.getElementById('auth-renewal-banner-text');
  const needsAuthRenewal = Boolean(st?.authRenewalRequired);

  if (restoreAuthBtn) {
    restoreAuthBtn.classList.add('is-visible');
  }
  if (authBannerEl) {
    authBannerEl.classList.toggle('is-visible', needsAuthRenewal);
    if (authBannerTextEl && needsAuthRenewal) {
      authBannerTextEl.textContent = `🟠 ${st.authRenewalMessage || 'Autorisation du dossier local expirée — vos données locales restent protégées hors-ligne.'}`;
    }
  }

  if (headerLockBtn) {
    headerLockBtn.classList.remove('is-visible');
    headerLockBtn.disabled = true;
    headerLockBtn.setAttribute('aria-disabled', 'true');
    headerLockBtn.classList.add('is-untested-option-locked');
  }
  if (headerAuthBtn && !win.PWAManager?.updateHeaderSyncBadge) {
    const fsaAuthorized = Boolean(
      st?.fsaDirectoryAuthorized || win.StandaloneStorage?.isFsaDirectoryAuthorized?.()
    );
    const linkedName = String(win.StandaloneStorage?.getLinkedFsaDirectoryName?.() || '').trim();
    const pathHint = readFsaFullPathHint();
    const isConnected = fsaAuthorized && !needsAuthRenewal && st?.badgeCode !== 'auth_or_config_error';
    headerAuthBtn.classList.remove('is-auth-warning', 'is-auth-connecting');
    headerAuthBtn.classList.toggle('is-auth-ok', isConnected);
    headerAuthBtn.classList.toggle('is-auth-disconnected', !isConnected);
    const parts = [isConnected ? 'Connecté' : 'Non connecté'];
    if (linkedName) parts.push(`Dossier : ${linkedName}`);
    if (pathHint) parts.push(`Chemin : ${pathHint}`);
    const fallbackTooltip = parts.join(' — ');
    headerAuthBtn.title = fallbackTooltip;
    headerAuthBtn.setAttribute('aria-label', fallbackTooltip);
  }

  const isCloudMode = st.mode === 'cloud';
  const gdriveState = win.StandaloneStorage.getGoogleDriveConnectionState?.() || null;
  const onedriveState = win.StandaloneStorage.getOneDriveConnectionState?.() || null;
  const unlockedProvider = win.StandaloneStorage.getUnlockedVaultConfig?.()?.cloud?.provider;
  const isOneDriveActive =
    isCloudMode &&
    Boolean(
      onedriveState?.connected || (!gdriveState?.connected && unlockedProvider === 'onedrive')
    );
  const effectiveMode = isCloudMode ? 'cloud' : 'fsa';
  if (activeBadgeEl) {
    activeBadgeEl.textContent = isOneDriveActive
      ? 'Microsoft OneDrive (API Graph v1.0)'
      : isCloudMode
        ? 'Google Drive Personnel (API REST v3)'
        : modeLabels[effectiveMode] || 'Dossier local PC / Mac (File System Access)';
  }
  if (restoreAuthBtn) {
    const nextAuthBtnLabel =
      isOneDriveActive && needsAuthRenewal
        ? 'Reconnecter Microsoft OneDrive'
        : isCloudMode && needsAuthRenewal
          ? 'Reconnecter Google Drive'
          : "Rétablir l'autorisation";
    restoreAuthBtn.innerHTML = `${clayIconSvg('69B')} ${nextAuthBtnLabel}`;
  }

  if (summaryEl) {
    const activeNom = AppState.parametres?.liste_nom || DEFAULT_INITIAL_AGENDA_NAME;
    if (isOneDriveActive) {
      const accountLabel =
        onedriveState?.accountEmail || st.connectedAccountEmail || 'Compte Microsoft OneDrive lié';
      const folderName =
        onedriveState?.rootFolderName || st.targetFolderName || 'Mes-agendas_autonomes';
      const sharedSuffix = onedriveState?.isSharedFolder ? ' · dossier partagé' : '';
      if (needsAuthRenewal) {
        summaryEl.style.color = 'var(--color-warning-text, #d97706)';
        summaryEl.textContent = `🟠 ${st.authRenewalMessage || `Jeton OAuth2 expiré pour ${accountLabel} — vos éléments et sous-éléments locaux restent protégés. Cliquez sur « Reconnecter Microsoft OneDrive ».`}`;
      } else if (
        st.badgeCode === 'auth_or_config_error' ||
        st.badgeCode === 'conflict_pending' ||
        Boolean(st.lastError)
      ) {
        summaryEl.style.color =
          AppState.parametres?.theme === 'clair' || AppState.parametres?.theme === 'leger'
            ? '#991b1b'
            : '#f87171';
        summaryEl.textContent = `⚠️ ${st.lastError || 'Conflit ou erreur de synchronisation Microsoft OneDrive détecté.'}`;
      } else if (st.online === false || st.usingOfflineFallback) {
        const pend = st.pendingCount || 0;
        summaryEl.style.color = 'var(--color-warning-text, #d97706)';
        summaryEl.textContent = `🟠 Hors-ligne (${accountLabel} · dossier « ${folderName} »${sharedSuffix}) — ${pend > 0 ? `${pend} modification(s) locale(s) en attente de synchronisation` : 'lecture/écriture locales actives sans perte'}.`;
      } else {
        summaryEl.style.color = 'var(--color-text-muted)';
        const syncPart = st.lastSyncedAt
          ? ` · Dernière synchro : ${new Date(st.lastSyncedAt).toLocaleString('fr-FR')}`
          : '';
        summaryEl.textContent = `🟢 Connecté à Microsoft OneDrive (${accountLabel}) · Répertoire « ${folderName} »${sharedSuffix} · Agenda actif « ${activeNom} »${syncPart}.`;
      }
    } else if (isCloudMode) {
      const accountLabel =
        gdriveState?.accountEmail || st.connectedAccountEmail || 'Compte Google Drive lié';
      const folderName =
        gdriveState?.rootFolderName || st.targetFolderName || 'Mes-agendas_autonomes';
      if (needsAuthRenewal) {
        summaryEl.style.color = 'var(--color-warning-text, #d97706)';
        summaryEl.textContent = `🟠 ${st.authRenewalMessage || `Jeton OAuth2 expiré pour ${accountLabel} — vos éléments et sous-éléments locaux restent protégés. Cliquez sur « Reconnecter Google Drive ».`}`;
      } else if (
        st.badgeCode === 'auth_or_config_error' ||
        st.badgeCode === 'conflict_pending' ||
        Boolean(st.lastError)
      ) {
        summaryEl.style.color =
          AppState.parametres?.theme === 'clair' || AppState.parametres?.theme === 'leger'
            ? '#991b1b'
            : '#f87171';
        summaryEl.textContent = `⚠️ ${st.lastError || 'Conflit ou erreur de synchronisation Google Drive détecté.'}`;
      } else if (st.online === false || st.usingOfflineFallback) {
        const pend = st.pendingCount || 0;
        summaryEl.style.color = 'var(--color-warning-text, #d97706)';
        summaryEl.textContent = `🟠 Hors-ligne (${accountLabel} · dossier « ${folderName} ») — ${pend > 0 ? `${pend} modification(s) locale(s) en attente de synchronisation` : 'lecture/écriture locales actives sans perte'}.`;
      } else {
        summaryEl.style.color = 'var(--color-text-muted)';
        const syncPart = st.lastSyncedAt
          ? ` · Dernière synchro : ${new Date(st.lastSyncedAt).toLocaleString('fr-FR')}`
          : '';
        summaryEl.textContent = `🟢 Connecté à Google Drive (${accountLabel}) · Répertoire « ${folderName} » · Agenda actif « ${activeNom} »${syncPart}.`;
      }
    } else {
      const linkedName = win.StandaloneStorage.getLinkedFsaDirectoryName();
      if (needsAuthRenewal) {
        summaryEl.style.color = 'var(--color-warning-text, #d97706)';
        summaryEl.textContent = `🟠 ${st.authRenewalMessage || "Autorisation expirée — cliquez sur « 🔑 Rétablir l'autorisation » ci-dessous pour reconnecter votre dossier local."}`;
      } else if (
        st.state === 'error' ||
        st.state === 'conflict' ||
        st.badgeCode === 'auth_or_config_error' ||
        st.badgeCode === 'conflict_pending'
      ) {
        summaryEl.style.color =
          AppState.parametres?.theme === 'clair' || AppState.parametres?.theme === 'leger'
            ? '#991b1b'
            : '#f87171';
        summaryEl.textContent = `⚠️ ${st.lastError || 'Conflit ou erreur de synchronisation détecté.'}`;
      } else if (!linkedName) {
        summaryEl.style.color = 'var(--color-text-muted)';
        summaryEl.textContent = `📁 Sélectionnez votre dossier local PC/Mac (« 📁 Choisir un dossier... ») ou connectez votre compte Google Drive ou Microsoft OneDrive pour synchroniser automatiquement index_agendas.json et l'agenda actif « ${activeNom} ».`;
      } else if (st.usingOfflineFallback && !st.lastError) {
        summaryEl.style.color = 'var(--color-warning-text, #d97706)';
        const pend = st.pendingOperations || st.pendingCount || 0;
        const pendNote = pend > 0 ? ` (${pend} modification(s) en attente)` : '';
        summaryEl.textContent = `🟠 Miroir local actif pour le dossier « ${linkedName} » — cliquez sur « 🔑 Rétablir l'autorisation » ou « 🔄 Synchroniser maintenant » ci-dessous pour réactiver l'accès direct${pendNote}.`;
      } else if ((st.pendingOperations || st.pendingCount || 0) > 0) {
        const pend = st.pendingOperations || st.pendingCount || 0;
        summaryEl.style.color = 'var(--color-warning-text, #d97706)';
        summaryEl.textContent = `🟠 ${pend} modification(s) en file d'attente hors-ligne vers le dossier « ${linkedName} » (synchronisation automatique dès reconnexion).`;
      } else {
        summaryEl.style.color = 'var(--color-text-muted)';
        const syncPart = st.lastSyncedAt
          ? ` · Dernière synchro : ${new Date(st.lastSyncedAt).toLocaleTimeString('fr-FR')}`
          : '';
        summaryEl.textContent = `🟢 Dossier local « ${linkedName} » opérationnel (agenda actif : « ${activeNom} »)${syncPart}.`;
      }
    }
  }

  // Mise à jour de la carte d'état détaillée Google Drive dans #storage-mode-panel-cloud
  const gdriveIdentityEl = document.getElementById('gdrive-account-identity');
  const gdriveFolderBadgeEl = document.getElementById('gdrive-target-folder-badge');
  const gdriveLastSyncEl = document.getElementById('gdrive-last-sync-label');
  const gdriveStateEl = document.getElementById('gdrive-sync-state-label') as HTMLElement | null;
  const gdriveDiagBoxEl = document.getElementById('gdrive-error-diagnostic-box') as HTMLElement | null;
  const gdriveDiagTextEl = document.getElementById('gdrive-error-diagnostic-text');
  const gdriveSyncBtn = document.getElementById('btn-gdrive-sync-now') as HTMLButtonElement | null;
  const gdriveDisconnectBtn = document.getElementById('btn-gdrive-disconnect') as HTMLButtonElement | null;
  const gdriveFolderInput = document.getElementById('storage-cloud-folder-input') as HTMLInputElement | null;
  const gdriveProfileInput = document.getElementById('storage-cloud-profile-id-input') as HTMLInputElement | null;

  if (gdriveState) {
    const isConnected = Boolean(gdriveState.connected);
    if (gdriveIdentityEl) {
      if (isConnected && gdriveState.accountEmail) {
        gdriveIdentityEl.textContent =
          gdriveState.accountDisplayName && gdriveState.accountDisplayName !== gdriveState.accountEmail
            ? `${gdriveState.accountDisplayName} (${gdriveState.accountEmail})`
            : gdriveState.accountEmail;
      } else {
        gdriveIdentityEl.textContent = 'Non connecté';
      }
    }
    if (gdriveFolderBadgeEl) {
      gdriveFolderBadgeEl.textContent = gdriveState.rootFolderName || 'Mes-agendas_autonomes';
    }
    if (gdriveLastSyncEl) {
      gdriveLastSyncEl.textContent = gdriveState.lastSyncedAt
        ? new Date(gdriveState.lastSyncedAt).toLocaleString('fr-FR')
        : 'Aucune synchronisation récente';
    }
    if (gdriveStateEl) {
      if (!isConnected) {
        gdriveStateEl.style.color = 'var(--color-text-muted)';
        gdriveStateEl.textContent = 'Non connecté (stockage local actif)';
      } else if (gdriveState.syncing) {
        gdriveStateEl.style.color = 'var(--color-primary, #0284c7)';
        gdriveStateEl.textContent = 'Synchronisation en cours…';
      } else if (gdriveState.authRenewalRequired) {
        gdriveStateEl.style.color = 'var(--color-warning-text, #d97706)';
        gdriveStateEl.textContent = 'Jeton OAuth2 expiré — Reconnexion requise';
      } else if (!gdriveState.online || st.usingOfflineFallback) {
        gdriveStateEl.style.color = 'var(--color-warning-text, #d97706)';
        gdriveStateEl.textContent =
          gdriveState.pendingCount > 0
            ? `Hors-ligne (${gdriveState.pendingCount} modification(s) locale(s) en attente)`
            : 'Hors-ligne (cache local actif)';
      } else if (gdriveState.errorDiagnostic) {
        gdriveStateEl.style.color = 'var(--color-danger-text, #dc2626)';
        gdriveStateEl.textContent = 'Erreur de synchronisation';
      } else {
        gdriveStateEl.style.color = 'var(--color-success-text, #16a34a)';
        gdriveStateEl.textContent = 'Synchronisé';
      }
    }
    if (gdriveDiagBoxEl && gdriveDiagTextEl) {
      const showDiag = isConnected && Boolean(gdriveState.authRenewalRequired || gdriveState.errorDiagnostic);
      gdriveDiagBoxEl.style.display = showDiag ? 'block' : 'none';
      if (showDiag) {
        gdriveDiagTextEl.textContent = [
          `Compte Google Drive : ${gdriveState.accountEmail || 'inconnu'} (profil : ${gdriveState.profileId})`,
          `Répertoire virtuel : ${gdriveState.rootFolderName}`,
          `État : ${gdriveState.errorDiagnostic || gdriveState.badgeLabel}`,
          `Protection locale : ${gdriveState.pendingCount} écriture(s) conservée(s) localement en attente de synchronisation.`,
        ].join('\n');
      }
    }
    if (gdriveSyncBtn) {
      gdriveSyncBtn.disabled = !isConnected;
    }
    if (gdriveDisconnectBtn) {
      gdriveDisconnectBtn.disabled = !isConnected;
    }
    const gdriveGoogleSignInBtn = document.getElementById('btn-gdrive-google-signin') as HTMLButtonElement | null;
    const gdriveGoogleSignInLabel = document.getElementById('btn-gdrive-google-signin-label');
    const startupGoogleSignInBtn = document.getElementById('btn-startup-google-drive-signin') as HTMLButtonElement | null;
    const builtInAvailable = Boolean(
      gdriveState.builtInGoogleAuthAvailable ?? win.StandaloneStorage.isBuiltInGoogleAuthAvailable?.()
    );
    if (gdriveGoogleSignInBtn) {
      gdriveGoogleSignInBtn.style.display = builtInAvailable ? 'inline-flex' : 'none';
    }
    if (startupGoogleSignInBtn) {
      startupGoogleSignInBtn.style.display = builtInAvailable ? 'inline-flex' : 'none';
    }
    if (gdriveGoogleSignInLabel) {
      gdriveGoogleSignInLabel.textContent = isConnected
        ? 'Changer ou reconnecter avec Google'
        : 'Se connecter avec Google';
    }
    if (gdriveFolderInput && document.activeElement !== gdriveFolderInput && gdriveState.rootFolderName) {
      gdriveFolderInput.value = gdriveState.rootFolderName;
    }
    if (gdriveProfileInput && document.activeElement !== gdriveProfileInput && gdriveState.profileId) {
      gdriveProfileInput.value = gdriveState.profileId;
    }
  }

  // Mise à jour de la carte d'état détaillée Microsoft OneDrive dans #storage-mode-panel-onedrive
  const onedriveIdentityEl = document.getElementById('onedrive-account-identity');
  const onedriveFolderBadgeEl = document.getElementById('onedrive-target-folder-badge');
  const onedriveFolderKindEl = document.getElementById('onedrive-folder-kind-label') as HTMLElement | null;
  const onedriveLastSyncEl = document.getElementById('onedrive-last-sync-label');
  const onedriveStateEl = document.getElementById('onedrive-sync-state-label') as HTMLElement | null;
  const onedriveDiagBoxEl = document.getElementById('onedrive-error-diagnostic-box') as HTMLElement | null;
  const onedriveDiagTextEl = document.getElementById('onedrive-error-diagnostic-text');
  const onedriveSyncBtn = document.getElementById('btn-onedrive-sync-now') as HTMLButtonElement | null;
  const onedriveDisconnectBtn = document.getElementById('btn-onedrive-disconnect') as HTMLButtonElement | null;
  const onedriveSignInLabel = document.getElementById('btn-onedrive-ms-signin-label');
  const onedriveFolderInput = document.getElementById('storage-onedrive-folder-input') as HTMLInputElement | null;
  const onedriveClientIdInput = document.getElementById('storage-onedrive-client-id-input') as HTMLInputElement | null;
  const onedriveProfileInput = document.getElementById('storage-onedrive-profile-id-input') as HTMLInputElement | null;
  const onedriveRedirectDisplay = document.getElementById('onedrive-redirect-uri-display');
  const startupOneDriveSignInBtn = document.getElementById('btn-startup-onedrive-signin') as HTMLButtonElement | null;

  if (onedriveRedirectDisplay) {
    onedriveRedirectDisplay.textContent = computeLiveOneDriveRedirectUri();
  }

  const effectiveOneDriveClientId =
    readLocalOneDriveClientId() || String(onedriveState?.defaultClientId || '').trim();
  if (startupOneDriveSignInBtn) {
    startupOneDriveSignInBtn.style.display =
      Boolean(effectiveOneDriveClientId || onedriveState?.accountEmail || isOneDriveActive)
        ? 'inline-flex'
        : 'none';
  }

  if (onedriveState) {
    const isOdConnected = Boolean(onedriveState.connected);
    if (onedriveIdentityEl) {
      if (isOdConnected && onedriveState.accountEmail) {
        onedriveIdentityEl.textContent =
          onedriveState.accountDisplayName &&
          onedriveState.accountDisplayName !== onedriveState.accountEmail
            ? `${onedriveState.accountDisplayName} (${onedriveState.accountEmail})`
            : onedriveState.accountEmail;
      } else {
        onedriveIdentityEl.textContent = 'Non connecté';
      }
    }
    if (onedriveFolderBadgeEl) {
      onedriveFolderBadgeEl.textContent = onedriveState.rootFolderName || 'Mes-agendas_autonomes';
    }
    if (onedriveFolderKindEl) {
      if (onedriveState.isSharedFolder) {
        onedriveFolderKindEl.style.color = 'var(--color-primary, #0284c7)';
        onedriveFolderKindEl.textContent = 'Dossier partagé par un collègue';
      } else {
        onedriveFolderKindEl.style.color = 'var(--color-text-muted)';
        onedriveFolderKindEl.textContent = 'Dossier personnel';
      }
    }
    if (onedriveLastSyncEl) {
      onedriveLastSyncEl.textContent = onedriveState.lastSyncedAt
        ? new Date(onedriveState.lastSyncedAt).toLocaleString('fr-FR')
        : 'Aucune synchronisation récente';
    }
    if (onedriveStateEl) {
      if (!isOdConnected) {
        onedriveStateEl.style.color = 'var(--color-text-muted)';
        onedriveStateEl.textContent = 'Non connecté (stockage local actif)';
      } else if (onedriveState.syncing) {
        onedriveStateEl.style.color = 'var(--color-primary, #0284c7)';
        onedriveStateEl.textContent = 'Synchronisation en cours…';
      } else if (onedriveState.authRenewalRequired) {
        onedriveStateEl.style.color = 'var(--color-warning-text, #d97706)';
        onedriveStateEl.textContent = 'Session Microsoft expirée — Reconnexion requise';
      } else if (!onedriveState.online || st.usingOfflineFallback) {
        onedriveStateEl.style.color = 'var(--color-warning-text, #d97706)';
        onedriveStateEl.textContent =
          onedriveState.pendingCount > 0
            ? `Hors-ligne (${onedriveState.pendingCount} modification(s) locale(s) en attente)`
            : 'Hors-ligne (cache local actif)';
      } else if (onedriveState.errorDiagnostic) {
        onedriveStateEl.style.color = 'var(--color-danger-text, #dc2626)';
        onedriveStateEl.textContent = 'Erreur de synchronisation';
      } else {
        onedriveStateEl.style.color = 'var(--color-success-text, #16a34a)';
        onedriveStateEl.textContent = 'Synchronisé';
      }
    }
    if (onedriveDiagBoxEl && onedriveDiagTextEl) {
      const showOdDiag =
        isOdConnected && Boolean(onedriveState.authRenewalRequired || onedriveState.errorDiagnostic);
      onedriveDiagBoxEl.style.display = showOdDiag ? 'block' : 'none';
      if (showOdDiag) {
        onedriveDiagTextEl.textContent = [
          `Compte Microsoft OneDrive : ${onedriveState.accountEmail || 'inconnu'} (profil : ${onedriveState.profileId})`,
          `Répertoire virtuel : ${onedriveState.rootFolderName}${onedriveState.isSharedFolder ? ' (dossier partagé)' : ''}`,
          `État : ${onedriveState.errorDiagnostic || onedriveState.badgeLabel}`,
          `Protection locale : ${onedriveState.pendingCount} écriture(s) conservée(s) localement en attente de synchronisation.`,
        ].join('\n');
      }
    }
    if (onedriveSyncBtn) {
      onedriveSyncBtn.disabled = !isOdConnected;
    }
    if (onedriveDisconnectBtn) {
      onedriveDisconnectBtn.disabled = !isOdConnected;
    }
    if (onedriveSignInLabel) {
      onedriveSignInLabel.textContent = isOdConnected
        ? 'Changer ou reconnecter avec Microsoft'
        : 'Se connecter avec Microsoft';
    }
    if (
      onedriveFolderInput &&
      document.activeElement !== onedriveFolderInput &&
      onedriveState.rootFolderName
    ) {
      onedriveFolderInput.value = onedriveState.rootFolderName;
    }
    if (
      onedriveClientIdInput &&
      document.activeElement !== onedriveClientIdInput &&
      !onedriveClientIdInput.value &&
      effectiveOneDriveClientId
    ) {
      onedriveClientIdInput.value = effectiveOneDriveClientId;
    }
    if (
      onedriveProfileInput &&
      document.activeElement !== onedriveProfileInput &&
      onedriveState.profileId
    ) {
      onedriveProfileInput.value = onedriveState.profileId;
    }
  }

  if (fsaLabelEl) {
    const linkedName = win.StandaloneStorage.getLinkedFsaDirectoryName();
    const fsaSupported = win.StandaloneStorage.isFsaSupported();
    fsaLabelEl.textContent =
      linkedName ||
      (fsaSupported
        ? 'Aucun dossier sélectionné'
        : 'Non supporté sur ce navigateur mobile (utilisez l’onglet Google Drive ou Microsoft OneDrive ci-dessus, ou un export .zip)');
  }
  const fsaPathInput = document.getElementById('storage-fsa-full-path-input') as HTMLInputElement | null;
  if (fsaPathInput && document.activeElement !== fsaPathInput) {
    fsaPathInput.value = readFsaFullPathHint();
  }
  syncVaultPersistenceControlsUI();
  win?.PWAManager?.updateHeaderSyncBadge?.(st);
}

async function finalizeConfirmedGoogleDriveConnection(params: {
  isReconnect: boolean;
  fromStartupModal: boolean;
  accessToken: string;
  tokenExpiresAt?: number;
  clientId?: string;
  rootFolderName: string;
  profileId: string;
  fallbackIdentity?: {
    email?: string;
    displayName?: string;
    googleUserId?: string;
  };
}): Promise<void> {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (!win?.StandaloneStorage) return;
  const tokenInp = document.getElementById('storage-cloud-token-input') as HTMLInputElement | null;
  const gdriveState = win.StandaloneStorage.getGoogleDriveConnectionState?.();
  const persistence = getSelectedVaultPersistenceOptions();

  if (params.isReconnect && gdriveState?.connected) {
    const rec = await win.StandaloneStorage.reconnectGoogleDriveAccount({
      accessToken: params.accessToken,
      tokenExpiresAt: params.tokenExpiresAt,
      persistence,
    });
    if (tokenInp) tokenInp.value = '';
    if (params.fromStartupModal) {
      closingStartupModalAfterAuthGrant = true;
      closeModal('modal-startup-storage-error');
    }
    setStartupDirectoryDegradedDismissed(false);
    reloadActiveAgendaFromOfflineDB();
    updateStorageSecurityUI();
    const cb = getUiCoreCallbacks();
    cb.updateHeaderUI?.();
    cb.renderActiveView?.();
    const msg = `Compte Google Drive « ${rec.sessionMeta.accountEmail} » ré-authentifié et synchronisé (${rec.synced} modification(s) envoyée(s)) !`;
    showStorageModalInlineFeedback(msg, 'success');
    showToast(msg, 'success');
    return;
  }

  const conn = await win.StandaloneStorage.connectGoogleDriveAccount({
    accessToken: params.accessToken,
    tokenExpiresAt: params.tokenExpiresAt,
    clientId: params.clientId || undefined,
    rootFolderName: params.rootFolderName,
    profileId: params.profileId,
    persistence,
    fallbackIdentity: params.fallbackIdentity,
  });
  if (tokenInp) tokenInp.value = '';
  if (params.fromStartupModal) {
    closingStartupModalAfterAuthGrant = true;
    closeModal('modal-startup-storage-error');
  }
  setStartupDirectoryDegradedDismissed(false);
  reloadActiveAgendaFromOfflineDB();
  updateStorageSecurityUI();
  const cb = getUiCoreCallbacks();
  cb.updateHeaderUI?.();
  cb.renderActiveView?.();
  const msg = `Compte Google Drive « ${conn.sessionMeta.accountEmail} » connecté sur le répertoire « ${conn.sessionMeta.rootFolderName} » !`;
  showStorageModalInlineFeedback(msg, 'success');
  showToast(msg, 'success');
}

function promptConfirmGoogleDriveSyncMutation(
  params: {
    accountEmail?: string;
    rootFolderName: string;
  },
  onConfirmed: () => Promise<void>
): void {
  const accountLabel = params.accountEmail ? `du compte « ${params.accountEmail} »` : 'sélectionné';
  openConfirmDeleteModal(
    `Autoriser la création et la mise à jour des fichiers d'agendas (index_agendas.json, agenda_*.json, medias/) dans le dossier « ${params.rootFolderName} » sur le Google Drive ${accountLabel} ?`,
    async () => {
      try {
        await onConfirmed();
      } catch (err: any) {
        const errMsg = err?.message || String(err);
        showStorageModalInlineFeedback(errMsg, 'danger');
        showToast(errMsg, 'danger');
        updateStorageSecurityUI();
      }
    },
    {
      title: '☁️ Confirmer la synchronisation Google Drive',
      confirmLabel: 'Synchroniser avec Google Drive',
      variant: 'reset',
    }
  );
}

function isSameAlreadyConfirmedGoogleDriveSession(params: {
  isReconnect: boolean;
  gdriveState: any;
  incomingEmail?: string;
  rootFolderName: string;
}): boolean {
  if (!params.isReconnect || !params.gdriveState?.connected) {
    return false;
  }
  const existingFolder = String(params.gdriveState.rootFolderName || '')
    .trim()
    .replace(/^\/+|\/+$/g, '');
  const requestedFolder = String(params.rootFolderName || '')
    .trim()
    .replace(/^\/+|\/+$/g, '');
  if (!existingFolder || existingFolder !== requestedFolder) {
    return false;
  }
  const existingEmail = String(params.gdriveState.accountEmail || '').trim().toLowerCase();
  const incomingEmail = String(params.incomingEmail || '').trim().toLowerCase();
  if (existingEmail && incomingEmail && existingEmail !== incomingEmail) {
    return false;
  }
  return true;
}

async function executeOneClickGoogleWorkspaceSignIn(options: {
  isReconnect: boolean;
  fromStartupModal: boolean;
}): Promise<void> {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (!win?.StandaloneStorage?.signInWithBuiltInGooglePopup) return;

  const folderInp = document.getElementById('storage-cloud-folder-input') as HTMLInputElement | null;
  const profileInp = document.getElementById('storage-cloud-profile-id-input') as HTMLInputElement | null;
  const gdriveState = win.StandaloneStorage.getGoogleDriveConnectionState?.();
  const rootFolderName =
    (folderInp?.value || gdriveState?.rootFolderName || 'Mes-agendas_autonomes')
      .trim()
      .replace(/^\/+|\/+$/g, '') || 'Mes-agendas_autonomes';
  const profileId = (profileInp?.value || gdriveState?.profileId || 'default').trim() || 'default';

  const signedIn = await win.StandaloneStorage.signInWithBuiltInGooglePopup({
    loginHintEmail: options.isReconnect ? gdriveState?.accountEmail || undefined : undefined,
    isReconnect: options.isReconnect,
  });

  const finalizeAction = async () => {
    await finalizeConfirmedGoogleDriveConnection({
      isReconnect: options.isReconnect,
      fromStartupModal: options.fromStartupModal,
      accessToken: signedIn.accessToken,
      tokenExpiresAt: signedIn.tokenExpiresAt,
      rootFolderName,
      profileId,
      fallbackIdentity: {
        email: signedIn.email,
        displayName: signedIn.displayName,
        googleUserId: signedIn.googleUserId,
      },
    });
  };

  if (
    isSameAlreadyConfirmedGoogleDriveSession({
      isReconnect: options.isReconnect,
      gdriveState,
      incomingEmail: signedIn.email,
      rootFolderName,
    })
  ) {
    await finalizeAction();
    return;
  }

  promptConfirmGoogleDriveSyncMutation(
    {
      accountEmail: signedIn.email,
      rootFolderName,
    },
    finalizeAction
  );
}

async function executeGoogleDriveConnectOrReconnect(options: {
  isReconnect: boolean;
  forceInteractiveOAuth: boolean;
}): Promise<void> {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (!win?.StandaloneStorage) return;

  const folderInp = document.getElementById('storage-cloud-folder-input') as HTMLInputElement | null;
  const clientInp = document.getElementById('storage-cloud-client-id-input') as HTMLInputElement | null;
  const tokenInp = document.getElementById('storage-cloud-token-input') as HTMLInputElement | null;
  const profileInp = document.getElementById('storage-cloud-profile-id-input') as HTMLInputElement | null;

  const gdriveState = win.StandaloneStorage.getGoogleDriveConnectionState?.();
  const rootFolderName =
    (folderInp?.value || gdriveState?.rootFolderName || 'Mes-agendas_autonomes')
      .trim()
      .replace(/^\/+|\/+$/g, '') || 'Mes-agendas_autonomes';
  const explicitClientId = (clientInp?.value || '').trim();
  const profileId = (profileInp?.value || gdriveState?.profileId || 'default').trim() || 'default';
  let accessToken = options.forceInteractiveOAuth ? '' : (tokenInp?.value || '').trim();
  let tokenExpiresAt: number | undefined;

  if (!accessToken && !explicitClientId && win.StandaloneStorage.isBuiltInGoogleAuthAvailable?.()) {
    await executeOneClickGoogleWorkspaceSignIn({
      isReconnect: options.isReconnect,
      fromStartupModal: false,
    });
    return;
  }

  const clientId = explicitClientId || (gdriveState?.defaultClientId || '').trim();
  if (!accessToken) {
    if (!clientId) {
      showStorageModalInlineFeedback(
        "Cliquez sur « Se connecter avec Google » ci-dessus, ou renseignez un Client ID / jeton d'accès OAuth2 dans les options avancées.",
        'warning'
      );
      return;
    }
    const oauthRes = await win.StandaloneStorage.openInteractiveGoogleDriveOAuth({
      clientId,
      loginHintEmail: gdriveState?.accountEmail || undefined,
      isReconnect: options.isReconnect,
      profileId,
      rootFolderName,
    });
    accessToken = oauthRes.accessToken;
    tokenExpiresAt = oauthRes.tokenExpiresAt;
    if (tokenInp) {
      tokenInp.value = accessToken;
    }
  }

  const finalizeAction = async () => {
    await finalizeConfirmedGoogleDriveConnection({
      isReconnect: options.isReconnect,
      fromStartupModal: false,
      accessToken,
      tokenExpiresAt,
      clientId: clientId || undefined,
      rootFolderName,
      profileId,
    });
  };

  if (
    isSameAlreadyConfirmedGoogleDriveSession({
      isReconnect: options.isReconnect,
      gdriveState,
      incomingEmail: gdriveState?.accountEmail || undefined,
      rootFolderName,
    })
  ) {
    await finalizeAction();
    return;
  }

  promptConfirmGoogleDriveSyncMutation(
    {
      accountEmail: gdriveState?.accountEmail || undefined,
      rootFolderName,
    },
    finalizeAction
  );
}

async function finalizeConfirmedOneDriveConnection(params: {
  isReconnect: boolean;
  fromStartupModal: boolean;
  accessToken: string;
  refreshToken?: string;
  tokenExpiresAt?: number;
  clientId?: string;
  rootFolderName: string;
  profileId: string;
}): Promise<void> {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (!win?.StandaloneStorage) return;
  const tokenInp = document.getElementById('storage-onedrive-token-input') as HTMLInputElement | null;
  const onedriveState = win.StandaloneStorage.getOneDriveConnectionState?.();
  const persistence = getSelectedVaultPersistenceOptions();

  if (params.isReconnect && onedriveState?.connected) {
    const rec = await win.StandaloneStorage.reconnectPersonalOneDrive({
      accessToken: params.accessToken,
      refreshToken: params.refreshToken,
      tokenExpiresAt: params.tokenExpiresAt,
      persistence,
    });
    if (tokenInp) tokenInp.value = '';
    if (params.fromStartupModal) {
      closingStartupModalAfterAuthGrant = true;
      closeModal('modal-startup-storage-error');
    }
    setStartupDirectoryDegradedDismissed(false);
    reloadActiveAgendaFromOfflineDB();
    updateStorageSecurityUI();
    const cb = getUiCoreCallbacks();
    cb.updateHeaderUI?.();
    cb.renderActiveView?.();
    const msg = `Compte Microsoft OneDrive « ${rec.sessionMeta.accountEmail} » ré-authentifié et synchronisé (${rec.synced} modification(s) envoyée(s)) !`;
    showStorageModalInlineFeedback(msg, 'success');
    showToast(msg, 'success');
    return;
  }

  const conn = await win.StandaloneStorage.connectPersonalOneDrive({
    accessToken: params.accessToken,
    refreshToken: params.refreshToken,
    tokenExpiresAt: params.tokenExpiresAt,
    clientId: params.clientId || undefined,
    rootFolderName: params.rootFolderName,
    profileId: params.profileId,
    persistence,
  });
  if (tokenInp) tokenInp.value = '';
  if (params.fromStartupModal) {
    closingStartupModalAfterAuthGrant = true;
    closeModal('modal-startup-storage-error');
  }
  setStartupDirectoryDegradedDismissed(false);
  reloadActiveAgendaFromOfflineDB();
  updateStorageSecurityUI();
  const cb = getUiCoreCallbacks();
  cb.updateHeaderUI?.();
  cb.renderActiveView?.();
  const sharedTag = conn.sessionMeta.cachedRootTarget?.isShared ? ' (dossier partagé)' : '';
  const msg = `Compte Microsoft OneDrive « ${conn.sessionMeta.accountEmail} » connecté sur le répertoire « ${conn.sessionMeta.rootFolderName} »${sharedTag} !`;
  showStorageModalInlineFeedback(msg, 'success');
  showToast(msg, 'success');
}

function promptConfirmOneDriveSyncMutation(
  params: {
    accountEmail?: string;
    rootFolderName: string;
  },
  onConfirmed: () => Promise<void>
): void {
  const accountLabel = params.accountEmail ? `du compte « ${params.accountEmail} »` : 'sélectionné';
  openConfirmDeleteModal(
    `Autoriser la création et la mise à jour des fichiers d'agendas (index_agendas.json, agenda_*.json, medias/) dans le dossier « ${params.rootFolderName} » sur le Microsoft OneDrive ${accountLabel} ?`,
    async () => {
      try {
        await onConfirmed();
      } catch (err: any) {
        const errMsg = err?.message || String(err);
        showStorageModalInlineFeedback(errMsg, 'danger');
        showToast(errMsg, 'danger');
        updateStorageSecurityUI();
      }
    },
    {
      title: '☁️ Confirmer la synchronisation Microsoft OneDrive',
      confirmLabel: 'Synchroniser avec Microsoft OneDrive',
      variant: 'reset',
    }
  );
}

function isSameAlreadyConfirmedOneDriveSession(params: {
  isReconnect: boolean;
  onedriveState: any;
  incomingEmail?: string;
  rootFolderName: string;
}): boolean {
  if (!params.isReconnect || !params.onedriveState?.connected) {
    return false;
  }
  const existingFolder = String(params.onedriveState.rootFolderName || '')
    .trim()
    .replace(/^\/+|\/+$/g, '');
  const requestedFolder = String(params.rootFolderName || '')
    .trim()
    .replace(/^\/+|\/+$/g, '');
  if (!existingFolder || existingFolder !== requestedFolder) {
    return false;
  }
  const existingEmail = String(params.onedriveState.accountEmail || '').trim().toLowerCase();
  const incomingEmail = String(params.incomingEmail || '').trim().toLowerCase();
  if (existingEmail && incomingEmail && existingEmail !== incomingEmail) {
    return false;
  }
  return true;
}

async function executeOneDriveConnectOrReconnect(options: {
  isReconnect: boolean;
  forceInteractiveOAuth: boolean;
  fromStartupModal?: boolean;
}): Promise<void> {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (!win?.StandaloneStorage) return;

  const folderInp = document.getElementById('storage-onedrive-folder-input') as HTMLInputElement | null;
  const clientInp = document.getElementById('storage-onedrive-client-id-input') as HTMLInputElement | null;
  const tokenInp = document.getElementById('storage-onedrive-token-input') as HTMLInputElement | null;
  const profileInp = document.getElementById('storage-onedrive-profile-id-input') as HTMLInputElement | null;

  const onedriveState = win.StandaloneStorage.getOneDriveConnectionState?.();
  const rawFolder = (
    folderInp?.value ||
    onedriveState?.rootFolderName ||
    'Mes-agendas_autonomes'
  ).trim();
  const isUrl = /^https?:\/\//i.test(rawFolder);
  const rootFolderName =
    (isUrl ? rawFolder : rawFolder.replace(/^\/+|\/+$/g, '')) || 'Mes-agendas_autonomes';
  const explicitClientId = (clientInp?.value || '').trim();
  const profileId = (profileInp?.value || onedriveState?.profileId || 'default').trim() || 'default';
  let accessToken = options.forceInteractiveOAuth ? '' : (tokenInp?.value || '').trim();
  let refreshToken: string | undefined;
  let tokenExpiresAt: number | undefined;

  const clientId =
    explicitClientId ||
    readLocalOneDriveClientId() ||
    String(onedriveState?.defaultClientId || '').trim();

  if (explicitClientId) {
    writeLocalOneDriveClientId(explicitClientId);
  }

  if (!accessToken) {
    if (!clientId) {
      if (options.fromStartupModal) {
        closeModal('modal-startup-storage-error');
        openStorageSecurityModal();
      }
      selectStorageModeTabUI('onedrive');
      const helpDetails = document.getElementById(
        'onedrive-client-id-help'
      ) as HTMLDetailsElement | null;
      if (helpDetails) {
        helpDetails.open = true;
      }
      const redirectDisplay = document.getElementById('onedrive-redirect-uri-display');
      if (redirectDisplay) {
        redirectDisplay.textContent = computeLiveOneDriveRedirectUri();
      }
      clientInp?.focus();
      showStorageModalInlineFeedback(
        "Renseignez d'abord votre Client ID Microsoft (Application SPA) dans le champ ci-dessous — l'aide pas-à-pas vient de s'ouvrir avec l'URL de redirection exacte à copier.",
        'warning'
      );
      return;
    }

    writeLocalOneDriveClientId(clientId);
    const oauthRes = await win.StandaloneStorage.openInteractiveOneDriveOAuth({
      clientId,
      loginHintEmail: options.isReconnect ? onedriveState?.accountEmail || undefined : undefined,
      isReconnect: options.isReconnect,
      profileId,
      rootFolderName,
    });
    accessToken = oauthRes.accessToken;
    refreshToken = oauthRes.refreshToken;
    tokenExpiresAt = oauthRes.tokenExpiresAt;
  }

  const finalizeAction = async () => {
    await finalizeConfirmedOneDriveConnection({
      isReconnect: options.isReconnect,
      fromStartupModal: Boolean(options.fromStartupModal),
      accessToken,
      refreshToken,
      tokenExpiresAt,
      clientId: clientId || undefined,
      rootFolderName,
      profileId,
    });
  };

  if (
    isSameAlreadyConfirmedOneDriveSession({
      isReconnect: options.isReconnect,
      onedriveState,
      incomingEmail: onedriveState?.accountEmail || undefined,
      rootFolderName,
    })
  ) {
    await finalizeAction();
    return;
  }

  promptConfirmOneDriveSyncMutation(
    {
      accountEmail: onedriveState?.accountEmail || undefined,
      rootFolderName,
    },
    finalizeAction
  );
}

export async function handleRestoreStorageAuthorization(): Promise<void> {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (!win?.StandaloneStorage) return;
  const st = win.StandaloneStorage.getStatus?.();
  if (st?.mode === 'cloud') {
    const gState = win.StandaloneStorage.getGoogleDriveConnectionState?.();
    const oState = win.StandaloneStorage.getOneDriveConnectionState?.();
    const unlockedProvider = win.StandaloneStorage.getUnlockedVaultConfig?.()?.cloud?.provider;
    const isOd = Boolean(
      oState?.connected || (!gState?.connected && unlockedProvider === 'onedrive')
    );
    try {
      if (isOd) {
        await executeOneDriveConnectOrReconnect({
          isReconnect: true,
          forceInteractiveOAuth: false,
        });
      } else {
        await executeGoogleDriveConnectOrReconnect({
          isReconnect: true,
          forceInteractiveOAuth: false,
        });
      }
    } catch (err: any) {
      const code = String(err?.code || '');
      if (code === 'OAUTH_REDIRECT_IN_PROGRESS' || code === 'OAUTH_POPUP_CLOSED') {
        if (code === 'OAUTH_POPUP_CLOSED') {
          showToast(
            err?.message ||
              (isOd
                ? 'Reconnexion Microsoft OneDrive annulée.'
                : 'Reconnexion Google Drive annulée.'),
            'info'
          );
        }
        return;
      }
      openStorageSecurityModal();
      selectStorageModeTabUI(isOd ? 'onedrive' : 'cloud');
      const errMsg = err?.message || String(err);
      showStorageModalInlineFeedback(errMsg, 'danger');
      updateStorageSecurityUI();
    }
    return;
  }

  setStartupDirectoryDegradedDismissed(false);
  void win.StandaloneStorage.prepareFsaUserGestureIfActive?.({ forceManual: true });
  const resumed = await win.StandaloneStorage.resumeFsaSessionOnUserGesture?.();
  if (resumed) {
    setStartupDirectoryDegradedDismissed(false);
    reloadActiveAgendaFromOfflineDB();
    updateStorageSecurityUI();
    showToast('Autorisation du dossier local rétablie et synchronisée !', 'success');
    return;
  }
  openStorageSecurityModal();
  selectStorageModeTabUI('fsa');
  if (win.StandaloneStorage.isFsaSupported?.()) {
    try {
      const res = await win.StandaloneStorage.pickFsaDirectory({ mode: 'quick', masterPin: '' });
      setStartupDirectoryDegradedDismissed(false);
      reloadActiveAgendaFromOfflineDB();
      updateStorageSecurityUI();
      showStorageModalInlineFeedback(
        `Dossier « ${res.directoryName} » connecté et synchronisé !`,
        'success'
      );
      showToast(
        `Autorisation rétablie sur le dossier local « ${res.directoryName} » !`,
        'success'
      );
      return;
    } catch (err: any) {
      openStartupStorageErrorModal(buildDirectoryModalFailureFromError(win, err));
      return;
    }
  }
  showStorageModalInlineFeedback(
    'Sélectionnez à nouveau votre dossier (« 📁 Choisir un dossier... ») ou connectez votre compte Google Drive ou Microsoft OneDrive.',
    'warning'
  );
}

export function openStorageSecurityModal(): void {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (!win?.StandaloneStorage) {
    showToast("Moteur de stockage en cours d'initialisation...", 'warning');
    return;
  }
  clearStorageModalInlineFeedback();
  const currentMode = win.StandaloneStorage.getStatus?.()?.mode;
  const gState = win.StandaloneStorage.getGoogleDriveConnectionState?.();
  const oState = win.StandaloneStorage.getOneDriveConnectionState?.();
  const unlockedProvider = win.StandaloneStorage.getUnlockedVaultConfig?.()?.cloud?.provider;
  const initialTab =
    currentMode === 'cloud'
      ? oState?.connected || (!gState?.connected && unlockedProvider === 'onedrive')
        ? 'onedrive'
        : 'cloud'
      : 'fsa';
  selectStorageModeTabUI(initialTab);
  updateStorageSecurityUI();
  win?.PWAManager?.syncPwaInstallUi?.();
  openModal('modal-storage-security');
}

export function clearStorageModalInlineFeedback(): void {
  if (typeof document === 'undefined') return;
  const resEl = document.getElementById('storage-test-conn-result') as HTMLElement | null;
  if (!resEl) return;
  delete resEl.dataset.persistentError;
  resEl.style.display = 'none';
  resEl.textContent = '';
}

export function showStorageModalInlineFeedback(message: string, kind = 'info'): void {
  if (typeof document === 'undefined') return;
  const resEl = document.getElementById('storage-test-conn-result') as HTMLElement | null;
  if (!resEl) return;
  const isLight = AppState.parametres?.theme === 'clair' || AppState.parametres?.theme === 'leger';
  resEl.style.display = 'block';
  if (kind === 'danger' || kind === 'error') {
    resEl.style.border = '1px solid #ef4444';
    resEl.style.background = 'rgba(239, 68, 68, 0.12)';
    resEl.style.color = isLight ? '#b91c1c' : '#f87171';
    renderPersistentInlineError(resEl, '❌ ' + message);
  } else if (kind === 'warning') {
    delete resEl.dataset.persistentError;
    resEl.style.border = '1px solid #f59e0b';
    resEl.style.background = 'rgba(245, 158, 11, 0.14)';
    resEl.style.color = isLight ? '#b45309' : '#fbbf24';
    resEl.textContent = '⚠️ ' + message;
  } else if (kind === 'success') {
    delete resEl.dataset.persistentError;
    resEl.style.border = '1px solid #22c55e';
    resEl.style.background = 'rgba(34, 197, 94, 0.12)';
    resEl.style.color = isLight ? '#15803d' : '#4ade80';
    resEl.textContent = '✅ ' + message;
  } else {
    delete resEl.dataset.persistentError;
    resEl.style.border = '1px solid var(--color-border)';
    resEl.style.background = 'var(--color-surface-hover)';
    resEl.style.color = 'var(--color-text)';
    resEl.textContent = message;
  }
  try {
    resEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  } catch {
    // Ignore
  }
}

let isManualSyncInFlight = false;
let suppressSyncBadgeClickUntil = 0;
let touchPreviewResetTimer: ReturnType<typeof setTimeout> | null = null;

const MIN_MANUAL_SYNC_SPIN_MS = 400;

function isConnectedStorageReadyForImmediateSync(win: any): boolean {
  const st = win?.StandaloneStorage?.getStatus?.();
  const vault = win?.StandaloneStorage?.getVaultSummary?.();
  if (vault?.locked) return false;
  if (!st || !['php', 'webdav', 'cloud', 'fsa'].includes(st.mode)) return false;
  if (typeof win?.StandaloneStorage?.syncNow !== 'function') return false;
  if (st.mode === 'fsa') {
    const linkedName = win?.StandaloneStorage?.getLinkedFsaDirectoryName?.();
    if (linkedName) return true;
    if (st.authRenewalRequired) return false;
    if (typeof win?.StandaloneStorage?.isFsaDirectoryAuthorized === 'function') {
      return Boolean(st.fsaDirectoryAuthorized || win.StandaloneStorage.isFsaDirectoryAuthorized());
    }
  }
  if (st.mode === 'cloud' && st.authRenewalRequired) {
    return false;
  }
  return true;
}

export async function handleHeaderSyncBadgeClick(
  ev?: Event,
  triggerSource: 'press' | 'click' = 'click'
): Promise<void> {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const targetEl =
    typeof Element !== 'undefined'
      ? ev?.currentTarget instanceof Element
        ? ev.currentTarget
        : ev?.target instanceof Element
          ? ev.target
          : null
      : null;

  if (
    targetEl?.classList.contains('is-dragging-menu-item') ||
    (typeof document !== 'undefined' && document.body?.classList.contains('is-dragging-menu-item'))
  ) {
    return;
  }

  const canSyncImmediately = isConnectedStorageReadyForImmediateSync(win);
  const badgeEl =
    (typeof document !== 'undefined'
      ? (document.getElementById('header-sync-badge') as HTMLElement | null)
      : null) || (targetEl as HTMLElement | null);

  if (triggerSource === 'press') {
    if (!canSyncImmediately) {
      // Conserve l'ouverture de la modale sur `click` pour préserver `isLongPressSuppressingClick`
      return;
    }
    const isTouchGesture = Boolean(
      (ev &&
        'pointerType' in ev &&
        (ev as PointerEvent).pointerType &&
        (ev as PointerEvent).pointerType !== 'mouse') ||
        (ev && 'touches' in ev)
    );
    if (isTouchGesture) {
      // Sur smartphone Android Chrome, `navigator.userActivation.isActive` ne passe à `true` qu'au `touchend`/`click` :
      // on démarre donc immédiatement la rotation visuelle synchrone au toucher tout en laissant `click` exécuter `syncNow()` avec le geste utilisateur actif.
      const activityBusy = Boolean(win?.AppActivityTracker?.getSnapshot?.()?.ioActive);
      if (!isManualSyncInFlight && !activityBusy && badgeEl) {
        if (badgeEl.dataset) badgeEl.dataset.manualSyncLock = '1';
        badgeEl.classList.remove(
          'sync-online',
          'sync-ok',
          'sync-local',
          'sync-unsynced',
          'sync-offline',
          'sync-busy',
          'sync-error',
          'is-hourglass-busy'
        );
        badgeEl.classList.add('is-io-active');
        badgeEl.setAttribute('data-sync-level', 'busy');
        badgeEl.setAttribute('aria-busy', 'true');
        void badgeEl.offsetWidth;
        if (touchPreviewResetTimer) {
          clearTimeout(touchPreviewResetTimer);
        }
        touchPreviewResetTimer = setTimeout(() => {
          touchPreviewResetTimer = null;
          if (!isManualSyncInFlight && badgeEl) {
            if (badgeEl.dataset) delete badgeEl.dataset.manualSyncLock;
            badgeEl.setAttribute('aria-busy', 'false');
            updateStorageSecurityUI();
          }
        }, 1200);
      }
      return;
    }
    suppressSyncBadgeClickUntil = Date.now() + 900;
  } else {
    if (touchPreviewResetTimer) {
      clearTimeout(touchPreviewResetTimer);
      touchPreviewResetTimer = null;
    }
    if (Date.now() < suppressSyncBadgeClickUntil) {
      ev?.preventDefault?.();
      if (badgeEl && !isManualSyncInFlight) {
        if (badgeEl.dataset) delete badgeEl.dataset.manualSyncLock;
        badgeEl.setAttribute('aria-busy', 'false');
        updateStorageSecurityUI();
      }
      return;
    }
    if (targetEl && isLongPressSuppressingClick(targetEl)) {
      ev?.preventDefault?.();
      if (badgeEl && !isManualSyncInFlight) {
        if (badgeEl.dataset) delete badgeEl.dataset.manualSyncLock;
        badgeEl.setAttribute('aria-busy', 'false');
        updateStorageSecurityUI();
      }
      return;
    }
  }

  if (canSyncImmediately) {
    const activityBusy = Boolean(win?.AppActivityTracker?.getSnapshot?.()?.ioActive);
    if (isManualSyncInFlight || activityBusy) {
      return;
    }

    // Premier tick synchrone (avant tout `await`) : démarrage sans latence de la rotation CSS
    isManualSyncInFlight = true;
    if (win) win.__isManualSyncInFlight = true;
    const startedAt = Date.now();

    if (badgeEl) {
      if (badgeEl.dataset) badgeEl.dataset.manualSyncLock = '1';
      badgeEl.classList.remove(
        'sync-online',
        'sync-ok',
        'sync-local',
        'sync-unsynced',
        'sync-offline',
        'sync-busy',
        'sync-error',
        'is-hourglass-busy'
      );
      badgeEl.classList.add('is-io-active');
      badgeEl.setAttribute('data-sync-level', 'busy');
      badgeEl.setAttribute('aria-busy', 'true');
      void badgeEl.offsetWidth;
    }

    try {
      setStartupDirectoryDegradedDismissed(false);
      void win?.StandaloneStorage?.prepareFsaUserGestureIfActive?.({ forceManual: true });
      syncRefTablesAndElements();
      if (typeof win?.StandaloneStorage?.resumeFsaSessionOnUserGesture === 'function') {
        await win.StandaloneStorage.resumeFsaSessionOnUserGesture().catch(() => false);
      }
      if (typeof win?.OfflineDB?.flushPendingSaves === 'function') {
        await win.OfflineDB.flushPendingSaves();
      }
      const syncRes = await win.StandaloneStorage.syncNow();
      reloadActiveAgendaFromOfflineDB();
      win.OfflineDB?.markExportedOrSynced?.(AppState.activeAgendaId);
      showToast(
        syncRes?.remaining > 0
          ? `Synchronisation partielle (${syncRes.remaining} opération(s) encore en attente).`
          : syncRes?.updatedFromRemote
            ? 'Synchronisation effectuée : nouveautés récupérées depuis votre autre appareil !'
            : 'Synchronisation du stockage autonome effectuée.',
        syncRes?.remaining > 0 ? 'warning' : 'success'
      );
    } catch (err: any) {
      showToast('Erreur de synchronisation : ' + (err?.message || String(err)), 'danger');
    } finally {
      const elapsed = Date.now() - startedAt;
      if (elapsed < MIN_MANUAL_SYNC_SPIN_MS) {
        await new Promise((resolve) => setTimeout(resolve, MIN_MANUAL_SYNC_SPIN_MS - elapsed));
      }
      isManualSyncInFlight = false;
      if (win) win.__isManualSyncInFlight = false;
      if (badgeEl) {
        if (badgeEl.dataset) delete badgeEl.dataset.manualSyncLock;
        badgeEl.setAttribute('aria-busy', 'false');
      }
      updateStorageSecurityUI();
    }
    return;
  }

  syncRefTablesAndElements();
  if (win?.OfflineDB?.hasPendingSaves?.()) {
    await win.OfflineDB.flushPendingSaves();
  }
  const vault = win?.StandaloneStorage?.getVaultSummary?.();
  if (vault?.locked) {
    openModal('modal-vault-unlock');
    return;
  }
  openStorageSecurityModal();
}

export function bindStorageVaultAndConflictEvents(): void {
  if (typeof document === 'undefined' || storageVaultEventsBound) return;
  storageVaultEventsBound = true;
  const win = typeof window !== 'undefined' ? (window as any) : undefined;

  document.getElementById('btn-header-auth')?.addEventListener('click', openStorageSecurityModal);

  const headerSyncBadge = document.getElementById('header-sync-badge');
  headerSyncBadge?.addEventListener('pointerdown', (ev: PointerEvent) => {
    if (typeof ev.button === 'number' && ev.button !== 0 && ev.pointerType === 'mouse') return;
    void handleHeaderSyncBadgeClick(ev, 'press');
  });
  headerSyncBadge?.addEventListener(
    'touchstart',
    (ev: TouchEvent) => {
      void handleHeaderSyncBadgeClick(ev, 'press');
    },
    { passive: true }
  );
  headerSyncBadge?.addEventListener('click', (ev: MouseEvent) => {
    void handleHeaderSyncBadgeClick(ev, 'click');
  });

  const copyAppLinkForMobileBrowser = async () => {
    const url = win?.location?.href || '';
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(url);
        showToast('Lien copié ! Collez-le dans Chrome ou Safari sur votre smartphone.', 'success');
        return;
      }
    } catch {
      // Fallback below
    }
    const tmp = document.createElement('input');
    tmp.value = url;
    document.body.appendChild(tmp);
    tmp.select();
    try {
      document.execCommand('copy');
    } catch {
      // Ignore
    }
    tmp.remove();
    showToast('Lien copié ! Collez-le dans Chrome ou Safari sur votre smartphone.', 'success');
  };
  document.getElementById('btn-copy-app-url-gsheet')?.addEventListener('click', () => {
    void copyAppLinkForMobileBrowser();
  });

  document.querySelectorAll<HTMLElement>('.storage-mode-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.getAttribute('data-storage-mode-tab') || 'browser';
      selectStorageModeTabUI(tab);
    });
  });

  document.querySelectorAll<HTMLInputElement>('input[name="storage-vault-persistence"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      syncVaultPersistenceControlsUI();
    });
  });

  const handleManualVaultLockClick = async (ev: Event) => {
    const targetEl =
      ev?.currentTarget instanceof Element
        ? ev.currentTarget
        : ev?.target instanceof Element
          ? ev.target
          : null;
    if (targetEl && isLongPressSuppressingClick(targetEl)) {
      ev.preventDefault();
      return;
    }
    if (!win?.StandaloneStorage?.lockVaultNow) return;
    try {
      const locked = await win.StandaloneStorage.lockVaultNow('manual');
      updateStorageSecurityUI();
      if (locked) {
        showStorageModalInlineFeedback(
          '🔒 Coffre-fort verrouillé en mémoire (mode hors-ligne local actif).',
          'info'
        );
        showToast('🔒 Coffre-fort chiffré verrouillé immédiatement.', 'info');
      }
    } catch (err: any) {
      showToast('Erreur verrouillage coffre-fort : ' + (err?.message || String(err)), 'danger');
    }
  };
  document.getElementById('btn-storage-lock-vault-now')?.addEventListener('click', (ev) => {
    void handleManualVaultLockClick(ev);
  });
  document.getElementById('btn-header-vault-lock')?.addEventListener('click', (ev) => {
    void handleManualVaultLockClick(ev);
  });

  document.getElementById('btn-storage-export-vault-key')?.addEventListener('click', async () => {
    if (!win?.StandaloneStorage?.exportVaultFile) return;
    const checked = document.querySelector<HTMLInputElement>(
      'input[name="storage-vault-persistence"]:checked'
    );
    const selectedMode = checked?.value || 'quick';
    if (selectedMode === 'none') {
      showStorageModalInlineFeedback(
        "L'exportation (.key.json) est désactivée en Mode 1 (« Ne pas mémoriser »). Sélectionnez le Mode 2 ou le Mode 3 puis cliquez sur « Enregistrer & Activer ».",
        'warning'
      );
      return;
    }
    try {
      const res = await win.StandaloneStorage.exportVaultFile({ triggerDownload: true });
      const msg =
        res.persistenceMode === 'pin'
          ? `Clé chiffrée AES-GCM « ${res.filename} » téléchargée (protégée par votre Code PIN maître).`
          : `Clé de configuration « ${res.filename} » téléchargée.`;
      showStorageModalInlineFeedback(msg, 'success');
      showToast(msg, 'success');
    } catch (err: any) {
      const errMsg = err?.message || String(err);
      showStorageModalInlineFeedback(errMsg, 'warning');
      showToast(errMsg, 'warning');
    }
  });

  document.getElementById('btn-storage-import-vault-key')?.addEventListener('click', () => {
    document.getElementById('storage-vault-import-key-input')?.click();
  });

  document.getElementById('storage-vault-import-key-input')?.addEventListener('change', async (e) => {
    const inputEl = e.target as HTMLInputElement | null;
    const file = inputEl?.files?.[0];
    if (!file || !win?.StandaloneStorage?.importVaultFile) return;
    try {
      const res = await win.StandaloneStorage.importVaultFile(file, { backgroundSync: true });
      updateStorageSecurityUI();
      if (res.requiresPin) {
        closeModal('modal-storage-security');
        const pinInput = document.getElementById('vault-unlock-pin-input') as HTMLInputElement | null;
        const errEl = document.getElementById('vault-unlock-error-msg');
        if (pinInput) pinInput.value = '';
        if (errEl) renderPersistentInlineError(errEl, '');
        openModal('modal-vault-unlock');
        setTimeout(() => document.getElementById('vault-unlock-pin-input')?.focus(), 40);
        showToast(
          'Clé chiffrée (.key.json) importée : saisissez votre Code PIN maître pour déverrouiller et activer la connexion.',
          'info'
        );
        return;
      }

      reloadActiveAgendaFromOfflineDB();
      updateGoogleSheetsAuthUI();
      if (res.fsaNeedsRelink) {
        selectStorageModeTabUI('fsa');
        showStorageModalInlineFeedback(
          'Clé importée ! Sélectionnez le dossier local sur cet appareil pour terminer la liaison.',
          'info'
        );
        showToast('Clé (.key.json) importée : choisissez votre dossier local sur cet appareil.', 'info');
      } else {
        closeModal('modal-storage-security');
        const label = win.StandaloneStorage.STORAGE_MODE_LABELS?.[res.modeHint] || res.modeHint;
        showToast(`Clé (.key.json) importée : mode « ${label} » restauré et activé !`, 'success');
        if (res.backgroundSyncPromise) {
          void res.backgroundSyncPromise.then((bg: any) => {
            reloadActiveAgendaFromOfflineDB();
            updateStorageSecurityUI();
            if (bg?.syncError) {
              showToast('Synchronisation distante après import : ' + bg.syncError, 'danger');
            }
          });
        }
      }
    } catch (err: any) {
      const errMsg = 'Import de la clé (.key.json) impossible : ' + (err?.message || String(err));
      showStorageModalInlineFeedback(errMsg, 'danger');
      showToast(errMsg, 'danger');
    } finally {
      if (inputEl) inputEl.value = '';
    }
  });

  document.getElementById('storage-webdav-auth-type')?.addEventListener('change', (e) => {
    const sel = e.target as HTMLSelectElement | null;
    const isBearer = sel?.value === 'bearer';
    const basicBox = document.getElementById('storage-webdav-basic-fields') as HTMLElement | null;
    const bearerBox = document.getElementById('storage-webdav-bearer-fields') as HTMLElement | null;
    if (basicBox) basicBox.style.display = isBearer ? 'none' : 'block';
    if (bearerBox) bearerBox.style.display = isBearer ? 'block' : 'none';
  });

  document.getElementById('btn-php-bridge-toggle-code')?.addEventListener('click', () => {
    const box = document.getElementById('php-bridge-code-container') as HTMLElement | null;
    const viewer = document.getElementById('php-bridge-code-viewer') as HTMLTextAreaElement | null;
    const btn = document.getElementById('btn-php-bridge-toggle-code');
    if (!box) return;
    if (viewer && !viewer.value && win?.StandaloneStorage?.getPhpBridgeSource) {
      viewer.value = win.StandaloneStorage.getPhpBridgeSource();
    }
    const isHidden = box.style.display === 'none' || !box.style.display;
    box.style.display = isHidden ? 'block' : 'none';
    if (btn) {
      const nextPhpLabel = isHidden ? 'Masquer le code PHP' : 'Afficher le code PHP';
      btn.innerHTML = `${clayIconSvg('8B')} ${nextPhpLabel}`;
      btn.setAttribute('title', nextPhpLabel);
      btn.setAttribute('aria-label', nextPhpLabel);
    }
  });

  document.getElementById('btn-php-bridge-copy-code')?.addEventListener('click', async () => {
    const src = win?.StandaloneStorage?.getPhpBridgeSource?.() || '';
    if (!src) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(src);
        showToast('Code complet de storage_bridge.php copié dans le presse-papiers !', 'success');
        return;
      }
    } catch {
      // Fallback below
    }
    const ta = document.createElement('textarea');
    ta.value = src;
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
    } catch {
      // Ignore
    }
    ta.remove();
    showToast('Code complet de storage_bridge.php copié !', 'success');
  });

  document.getElementById('btn-php-bridge-download-file')?.addEventListener('click', () => {
    win?.StandaloneStorage?.downloadPhpBridgeFile?.();
    showToast('Fichier storage_bridge.php téléchargé !', 'success');
  });

  document.getElementById('btn-browser-export-index-json')?.addEventListener('click', async () => {
    try {
      const fn = await win.StandaloneStorage.exportManualJson('index');
      showToast(`Fichier "${fn}" téléchargé.`, 'success');
    } catch (err: any) {
      showToast('Erreur export JSON : ' + (err?.message || String(err)), 'danger');
    }
  });

  document.getElementById('btn-browser-export-agenda-json')?.addEventListener('click', async () => {
    try {
      await saveStateToStorage({ immediate: true });
      const fn = await win.StandaloneStorage.exportManualJson('active_agenda', AppState.activeAgendaId);
      showToast(`Fichier "${fn}" téléchargé.`, 'success');
    } catch (err: any) {
      showToast('Erreur export JSON : ' + (err?.message || String(err)), 'danger');
    }
  });

  document.getElementById('btn-browser-import-json')?.addEventListener('click', () => {
    document.getElementById('browser-import-json-input')?.click();
  });

  document.getElementById('browser-import-json-input')?.addEventListener('change', async (e) => {
    const inputEl = e.target as HTMLInputElement | null;
    const files = inputEl?.files;
    if (!files || files.length === 0 || !win?.StandaloneStorage) return;
    try {
      const res = await win.StandaloneStorage.importManualJsonFiles(files);
      reloadActiveAgendaFromOfflineDB();
      showToast(
        res.importedFiles.length > 0
          ? `${res.importedFiles.length} fichier(s) JSON importé(s) (${res.importedFiles.join(', ')}).`
          : "Aucun fichier JSON d'agenda reconnu.",
        res.importedFiles.length > 0 ? 'success' : 'warning'
      );
    } catch (err: any) {
      showToast('Erreur import JSON : ' + (err?.message || String(err)), 'danger');
    } finally {
      if (inputEl) inputEl.value = '';
    }
  });

  document.getElementById('btn-storage-pick-fsa-dir')?.addEventListener('click', async (ev) => {
    const pickBtn = ev.currentTarget as HTMLButtonElement | null;
    if (!win?.StandaloneStorage || (pickBtn && pickBtn.disabled)) return;
    const persistence = getSelectedVaultPersistenceOptions();
    const hasSessionPin = Boolean(win.StandaloneStorage.hasUnlockedSessionPin?.());
    if (
      (persistence.mode as string) === 'pin' &&
      persistence.masterPin.trim().length < 4 &&
      !hasSessionPin
    ) {
      const pinBox = document.getElementById('storage-vault-pin-box') as HTMLElement | null;
      if (pinBox) pinBox.style.display = 'block';
      showStorageModalInlineFeedback(
        "Veuillez saisir un Code PIN maître d'au moins 4 caractères dans la section 2 ci-dessus.",
        'warning'
      );
      showToast("Veuillez saisir un Code PIN maître d'au moins 4 caractères.", 'warning');
      document.getElementById('storage-vault-pin-input')?.focus();
      return;
    }
    setStartupDirectoryDegradedDismissed(false);
    void win.StandaloneStorage.prepareFsaUserGestureIfActive?.({ forceManual: true });
    const origLabel = pickBtn ? pickBtn.innerHTML : '';
    if (pickBtn) {
      pickBtn.disabled = true;
      pickBtn.innerHTML = `${clayIconSvg('27B')} Connexion...`;
    }
    try {
      const res = await win.StandaloneStorage.pickFsaDirectory(persistence);
      setStartupDirectoryDegradedDismissed(false);
      selectStorageModeTabUI('fsa');
      reloadActiveAgendaFromOfflineDB();
      updateStorageSecurityUI();
      showStorageModalInlineFeedback(
        `Dossier « ${res.directoryName} » connecté (lecture/écriture accordées). Appuyez sur « 💾 Enregistrer & Activer » pour valider et fermer.`,
        'success'
      );
      showToast(`Dossier local "${res.directoryName}" connecté avec succès.`, 'success');
    } catch (err: any) {
      const failure = buildDirectoryModalFailureFromError(win, err);
      showStorageModalInlineFeedback(failure.leadMessage || 'Connexion au dossier local non établie.', 'danger');
      openStartupStorageErrorModal(failure);
    } finally {
      if (pickBtn) {
        pickBtn.disabled = false;
        pickBtn.innerHTML = origLabel;
      }
    }
  });

  const fsaPathInputEl = document.getElementById('storage-fsa-full-path-input') as HTMLInputElement | null;
  if (fsaPathInputEl) {
    const syncFsaPathHintFromInput = () => {
      writeFsaFullPathHint(fsaPathInputEl.value);
      win?.PWAManager?.updateHeaderSyncBadge?.();
    };
    fsaPathInputEl.addEventListener('input', syncFsaPathHintFromInput);
    fsaPathInputEl.addEventListener('change', syncFsaPathHintFromInput);
  }

  if (win?.StandaloneStorage?.consumePendingGoogleDriveOAuthRedirect) {
    void win.StandaloneStorage
      .consumePendingGoogleDriveOAuthRedirect()
      .then((redirectRes: any) => {
        if (redirectRes?.connected) {
          reloadActiveAgendaFromOfflineDB();
          updateStorageSecurityUI();
          showToast(
            `Compte Google Drive « ${redirectRes.sessionMeta?.accountEmail || ''} » connecté et synchronisé !`,
            'success'
          );
        }
      })
      .catch((err: any) => {
        if (err?.message) {
          showToast('Retour OAuth2 Google Drive : ' + err.message, 'danger');
        }
      });
  }

  if (win?.StandaloneStorage?.consumePendingOneDriveOAuthRedirectIfAny) {
    void win.StandaloneStorage
      .consumePendingOneDriveOAuthRedirectIfAny()
      .then((redirectRes: any) => {
        if (redirectRes?.connected) {
          reloadActiveAgendaFromOfflineDB();
          updateStorageSecurityUI();
          showToast(
            `Compte Microsoft OneDrive « ${redirectRes.sessionMeta?.accountEmail || ''} » connecté et synchronisé !`,
            'success'
          );
        }
      })
      .catch((err: any) => {
        if (err?.message) {
          showToast('Retour OAuth2 Microsoft OneDrive : ' + err.message, 'danger');
        }
      });
  }

  if (win?.StandaloneStorage?.initBuiltInGoogleAuth) {
    win.StandaloneStorage.initBuiltInGoogleAuth(
      () => updateStorageSecurityUI(),
      () => updateStorageSecurityUI()
    );
  }

  const onedriveRedirectEl = document.getElementById('onedrive-redirect-uri-display');
  if (onedriveRedirectEl) {
    onedriveRedirectEl.textContent = computeLiveOneDriveRedirectUri();
  }

  const onedriveClientInpEl = document.getElementById(
    'storage-onedrive-client-id-input'
  ) as HTMLInputElement | null;
  if (onedriveClientInpEl) {
    const savedOdClient = readLocalOneDriveClientId();
    if (savedOdClient && !onedriveClientInpEl.value) {
      onedriveClientInpEl.value = savedOdClient;
    }
    const syncOdClientInput = () => {
      writeLocalOneDriveClientId(onedriveClientInpEl.value);
      const startupOdBtn = document.getElementById(
        'btn-startup-onedrive-signin'
      ) as HTMLButtonElement | null;
      if (startupOdBtn) {
        startupOdBtn.style.display = onedriveClientInpEl.value.trim() ? 'inline-flex' : 'none';
      }
    };
    onedriveClientInpEl.addEventListener('input', syncOdClientInput);
    onedriveClientInpEl.addEventListener('change', syncOdClientInput);
  }

  const copyTextToClipboardWithFallback = async (text: string, toastSuccessMsg: string) => {
    if (!text) return;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        showToast(toastSuccessMsg, 'success');
        return;
      }
    } catch {
      // Repli textarea ci-dessous
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
    } catch {
      // Ignorer
    }
    ta.remove();
    showToast(toastSuccessMsg, 'success');
  };

  document.getElementById('btn-copy-onedrive-redirect-uri')?.addEventListener('click', () => {
    const uri = computeLiveOneDriveRedirectUri();
    void copyTextToClipboardWithFallback(
      uri,
      'URL de redirection Microsoft SPA copiée dans le presse-papiers.'
    );
  });

  document.getElementById('btn-gdrive-google-signin')?.addEventListener('click', async () => {
    const gdriveState = win?.StandaloneStorage?.getGoogleDriveConnectionState?.();
    const isReconnect = Boolean(gdriveState?.connected && gdriveState?.authRenewalRequired);
    try {
      await executeOneClickGoogleWorkspaceSignIn({
        isReconnect,
        fromStartupModal: false,
      });
    } catch (err: any) {
      const code = String(err?.code || '');
      if (code === 'OAUTH_REDIRECT_IN_PROGRESS' || code === 'OAUTH_POPUP_CLOSED') {
        if (code === 'OAUTH_POPUP_CLOSED') {
          showStorageModalInlineFeedback(err?.message || 'Connexion Google annulée.', 'info');
        }
        return;
      }
      const errMsg = err?.message || String(err);
      showStorageModalInlineFeedback(errMsg, 'danger');
      showToast(errMsg, 'danger');
      updateStorageSecurityUI();
    }
  });

  document.getElementById('btn-storage-cloud-oauth-popup')?.addEventListener('click', async () => {
    try {
      await executeGoogleDriveConnectOrReconnect({
        isReconnect: false,
        forceInteractiveOAuth: true,
      });
    } catch (err: any) {
      const code = String(err?.code || '');
      if (code === 'OAUTH_REDIRECT_IN_PROGRESS') return;
      const errMsg = 'Authentification Google Drive impossible : ' + (err?.message || String(err));
      showStorageModalInlineFeedback(errMsg, 'danger');
      showToast(errMsg, 'danger');
    }
  });

  document.getElementById('btn-gdrive-connect-now')?.addEventListener('click', async () => {
    try {
      await executeGoogleDriveConnectOrReconnect({
        isReconnect: false,
        forceInteractiveOAuth: false,
      });
    } catch (err: any) {
      const code = String(err?.code || '');
      if (code === 'OAUTH_REDIRECT_IN_PROGRESS') return;
      const errMsg = err?.message || String(err);
      showStorageModalInlineFeedback(errMsg, 'danger');
      updateStorageSecurityUI();
    }
  });

  document.getElementById('btn-gdrive-reconnect-oauth')?.addEventListener('click', async () => {
    try {
      await executeGoogleDriveConnectOrReconnect({
        isReconnect: true,
        forceInteractiveOAuth: false,
      });
    } catch (err: any) {
      const code = String(err?.code || '');
      if (code === 'OAUTH_REDIRECT_IN_PROGRESS') return;
      const errMsg = err?.message || String(err);
      showStorageModalInlineFeedback(errMsg, 'danger');
      updateStorageSecurityUI();
    }
  });

  document.getElementById('btn-copy-gdrive-diagnostic')?.addEventListener('click', () => {
    const diagText = document.getElementById('gdrive-error-diagnostic-text')?.textContent?.trim() || '';
    void copyTextToClipboardWithFallback(
      diagText,
      'Diagnostic Google Drive copié dans le presse-papiers.'
    );
  });

  document.getElementById('btn-gdrive-disconnect')?.addEventListener('click', () => {
    const gState = win?.StandaloneStorage?.getGoogleDriveConnectionState?.();
    const emailLabel = gState?.accountEmail ? `« ${gState.accountEmail} »` : 'lié';
    openConfirmDeleteModal(
      `Déconnecter le compte Google Drive ${emailLabel} ? Les jetons OAuth de cet utilisateur seront révoqués et supprimés sur cet appareil, tout en conservant 100 % de vos agendas, éléments et sous-éléments locaux intacts.`,
      async () => {
        try {
          await win?.StandaloneStorage?.disconnectGoogleDriveAccount?.();
          const tokenInp = document.getElementById('storage-cloud-token-input') as HTMLInputElement | null;
          if (tokenInp) tokenInp.value = '';
          reloadActiveAgendaFromOfflineDB();
          updateStorageSecurityUI();
          showStorageModalInlineFeedback(
            'Compte Google Drive déconnecté. Vos agendas et éléments locaux sont intégralement conservés.',
            'info'
          );
          showToast('Compte Google Drive déconnecté (données locales préservées).', 'info');
        } catch (err: any) {
          showToast('Erreur lors de la déconnexion : ' + (err?.message || String(err)), 'danger');
        }
      },
      {
        title: '☁️ Déconnecter le compte Google Drive',
        confirmLabel: 'Déconnecter',
        variant: 'reset',
      }
    );
  });

  document.getElementById('btn-gdrive-switch-profile')?.addEventListener('click', async () => {
    if (!win?.StandaloneStorage?.switchStorageUserProfile) return;
    const profileInp = document.getElementById('storage-cloud-profile-id-input') as HTMLInputElement | null;
    const targetProfile = (profileInp?.value || 'default').trim() || 'default';
    try {
      const switched = await win.StandaloneStorage.switchStorageUserProfile(targetProfile);
      const tokenInp = document.getElementById('storage-cloud-token-input') as HTMLInputElement | null;
      if (tokenInp) tokenInp.value = '';
      reloadActiveAgendaFromOfflineDB();
      updateStorageSecurityUI();
      const restoredLabel =
        switched.restoredProvider === 'onedrive'
          ? `session Microsoft OneDrive « ${switched.oneDriveSessionMeta?.accountEmail || ''} » restaurée`
          : `session Google Drive « ${switched.sessionMeta?.accountEmail || ''} » restaurée`;
      const info = switched.restoredCloudSession
        ? `Profil « ${switched.profileId} » activé (${restoredLabel}).`
        : `Profil local isolé « ${switched.profileId} » activé.`;
      showStorageModalInlineFeedback(info, 'info');
      showToast(info, 'info');
    } catch (err: any) {
      showStorageModalInlineFeedback(err?.message || String(err), 'danger');
    }
  });

  // --- Événements du panneau Microsoft OneDrive (OAuth 2.0 + PKCE S256) ---
  document.getElementById('btn-onedrive-ms-signin')?.addEventListener('click', async () => {
    const oState = win?.StandaloneStorage?.getOneDriveConnectionState?.();
    const isReconnect = Boolean(oState?.connected && oState?.authRenewalRequired);
    try {
      await executeOneDriveConnectOrReconnect({
        isReconnect,
        forceInteractiveOAuth: true,
        fromStartupModal: false,
      });
    } catch (err: any) {
      const code = String(err?.code || '');
      if (code === 'OAUTH_REDIRECT_IN_PROGRESS' || code === 'OAUTH_POPUP_CLOSED') {
        if (code === 'OAUTH_POPUP_CLOSED') {
          showStorageModalInlineFeedback(
            err?.message || 'Connexion Microsoft OneDrive annulée.',
            'info'
          );
        }
        return;
      }
      const errMsg = err?.message || String(err);
      showStorageModalInlineFeedback(errMsg, 'danger');
      showToast(errMsg, 'danger');
      updateStorageSecurityUI();
    }
  });

  document.getElementById('btn-onedrive-connect-now')?.addEventListener('click', async () => {
    try {
      await executeOneDriveConnectOrReconnect({
        isReconnect: false,
        forceInteractiveOAuth: false,
        fromStartupModal: false,
      });
    } catch (err: any) {
      const code = String(err?.code || '');
      if (code === 'OAUTH_REDIRECT_IN_PROGRESS') return;
      const errMsg = err?.message || String(err);
      showStorageModalInlineFeedback(errMsg, 'danger');
      updateStorageSecurityUI();
    }
  });

  document.getElementById('btn-onedrive-reconnect-oauth')?.addEventListener('click', async () => {
    try {
      await executeOneDriveConnectOrReconnect({
        isReconnect: true,
        forceInteractiveOAuth: false,
        fromStartupModal: false,
      });
    } catch (err: any) {
      const code = String(err?.code || '');
      if (code === 'OAUTH_REDIRECT_IN_PROGRESS') return;
      const errMsg = err?.message || String(err);
      showStorageModalInlineFeedback(errMsg, 'danger');
      updateStorageSecurityUI();
    }
  });

  document.getElementById('btn-copy-onedrive-diagnostic')?.addEventListener('click', () => {
    const diagText =
      document.getElementById('onedrive-error-diagnostic-text')?.textContent?.trim() || '';
    void copyTextToClipboardWithFallback(
      diagText,
      'Diagnostic Microsoft OneDrive copié dans le presse-papiers.'
    );
  });

  document.getElementById('btn-onedrive-disconnect')?.addEventListener('click', () => {
    const oState = win?.StandaloneStorage?.getOneDriveConnectionState?.();
    const emailLabel = oState?.accountEmail ? `« ${oState.accountEmail} »` : 'lié';
    openConfirmDeleteModal(
      `Déconnecter le compte Microsoft OneDrive ${emailLabel} ? Les jetons OAuth2 chiffrés de cet utilisateur seront supprimés sur cet appareil, tout en conservant 100 % de vos agendas, éléments et sous-éléments locaux intacts.`,
      async () => {
        try {
          await win?.StandaloneStorage?.disconnectPersonalOneDrive?.();
          const tokenInp = document.getElementById(
            'storage-onedrive-token-input'
          ) as HTMLInputElement | null;
          if (tokenInp) tokenInp.value = '';
          reloadActiveAgendaFromOfflineDB();
          updateStorageSecurityUI();
          showStorageModalInlineFeedback(
            'Compte Microsoft OneDrive déconnecté. Vos agendas et éléments locaux sont intégralement conservés.',
            'info'
          );
          showToast('Compte Microsoft OneDrive déconnecté (données locales préservées).', 'info');
        } catch (err: any) {
          showToast('Erreur lors de la déconnexion : ' + (err?.message || String(err)), 'danger');
        }
      },
      {
        title: '☁️ Déconnecter le compte Microsoft OneDrive',
        confirmLabel: 'Déconnecter',
        variant: 'reset',
      }
    );
  });

  document.getElementById('btn-onedrive-switch-profile')?.addEventListener('click', async () => {
    if (!win?.StandaloneStorage?.switchOneDriveProfile) return;
    const profileInp = document.getElementById(
      'storage-onedrive-profile-id-input'
    ) as HTMLInputElement | null;
    const targetProfile = (profileInp?.value || 'default').trim() || 'default';
    try {
      const switched = await win.StandaloneStorage.switchOneDriveProfile(targetProfile);
      const tokenInp = document.getElementById(
        'storage-onedrive-token-input'
      ) as HTMLInputElement | null;
      if (tokenInp) tokenInp.value = '';
      reloadActiveAgendaFromOfflineDB();
      updateStorageSecurityUI();
      const info = switched.restoredCloudSession
        ? `Profil « ${switched.profileId} » activé (session Microsoft OneDrive « ${switched.sessionMeta?.accountEmail || ''} » restaurée).`
        : `Profil local isolé « ${switched.profileId} » activé.`;
      showStorageModalInlineFeedback(info, 'info');
      showToast(info, 'info');
    } catch (err: any) {
      showStorageModalInlineFeedback(err?.message || String(err), 'danger');
    }
  });

  const runManualStorageSyncNow = async () => {
    if (!win?.StandaloneStorage) return;
    const stNow = win.StandaloneStorage.getStatus?.();
    if (stNow?.mode === 'cloud' && stNow?.authRenewalRequired) {
      const odActive = Boolean(win.StandaloneStorage.getOneDriveConnectionState?.()?.connected);
      const providerLabel = odActive ? 'Microsoft OneDrive' : 'Google Drive';
      showStorageModalInlineFeedback(
        `Le jeton ${providerLabel} a expiré : cliquez sur « Relancer l'authentification » pour renouveler la session et reprendre la synchronisation sans perte.`,
        'warning'
      );
      return;
    }
    setStartupDirectoryDegradedDismissed(false);
    void win.StandaloneStorage.prepareFsaUserGestureIfActive?.({ forceManual: true });
    try {
      if (typeof win.StandaloneStorage.resumeFsaSessionOnUserGesture === 'function') {
        await win.StandaloneStorage.resumeFsaSessionOnUserGesture().catch(() => false);
      }
      if (win.OfflineDB?.hasPendingSaves?.()) {
        await win.OfflineDB.flushPendingSaves();
      }
      const res = await win.StandaloneStorage.syncNow();
      reloadActiveAgendaFromOfflineDB();
      win.OfflineDB?.markExportedOrSynced?.(AppState.activeAgendaId);
      updateStorageSecurityUI();
      showToast(
        res.remaining > 0
          ? `Synchronisation partielle (${res.remaining} opération(s) en attente).`
          : res.updatedFromRemote
            ? 'Synchronisation terminée : nouveautés récupérées depuis votre autre appareil !'
            : 'Synchronisation terminée avec succès !',
        res.remaining > 0 ? 'warning' : 'success'
      );
    } catch (err: any) {
      updateStorageSecurityUI();
      if (win.StandaloneStorage.getStatus?.()?.mode === 'cloud') {
        showStorageModalInlineFeedback(err?.message || String(err), 'danger');
        return;
      }
      openStartupStorageErrorModal(buildDirectoryModalFailureFromError(win, err));
    }
  };

  document.getElementById('btn-gdrive-sync-now')?.addEventListener('click', () => {
    const stNow = win?.StandaloneStorage?.getStatus?.();
    if (stNow?.mode === 'cloud' && !stNow?.authRenewalRequired) {
      const gState = win?.StandaloneStorage?.getGoogleDriveConnectionState?.();
      const folderName = gState?.rootFolderName || 'Mes-agendas_autonomes';
      const emailPart = gState?.accountEmail ? ` (« ${gState.accountEmail} »)` : '';
      openConfirmDeleteModal(
        `Synchroniser et mettre à jour vos fichiers d'agendas dans le dossier « ${folderName} » de votre compte Google Drive${emailPart} ?`,
        async () => {
          await runManualStorageSyncNow();
        },
        {
          title: '☁️ Confirmer la synchronisation Google Drive',
          confirmLabel: 'Synchroniser maintenant',
          variant: 'reset',
        }
      );
      return;
    }
    void runManualStorageSyncNow();
  });

  document.getElementById('btn-onedrive-sync-now')?.addEventListener('click', () => {
    const stNow = win?.StandaloneStorage?.getStatus?.();
    if (stNow?.mode === 'cloud' && !stNow?.authRenewalRequired) {
      const oState = win?.StandaloneStorage?.getOneDriveConnectionState?.();
      const folderName = oState?.rootFolderName || 'Mes-agendas_autonomes';
      const emailPart = oState?.accountEmail ? ` (« ${oState.accountEmail} »)` : '';
      openConfirmDeleteModal(
        `Synchroniser et mettre à jour vos fichiers d'agendas dans le dossier « ${folderName} » de votre compte Microsoft OneDrive${emailPart} ?`,
        async () => {
          await runManualStorageSyncNow();
        },
        {
          title: '☁️ Confirmer la synchronisation Microsoft OneDrive',
          confirmLabel: 'Synchroniser maintenant',
          variant: 'reset',
        }
      );
      return;
    }
    void runManualStorageSyncNow();
  });

  document.getElementById('btn-storage-test-conn')?.addEventListener('click', async () => {
    if (!win?.StandaloneStorage) return;
    showStorageModalInlineFeedback('⏳ Test de connexion en cours...', 'info');
    try {
      const cfg = buildStorageConfigFromModalInputs();
      const res = await win.StandaloneStorage.testConnection(cfg);
      showStorageModalInlineFeedback(res.message, res.ok ? 'success' : 'danger');
    } catch (err: any) {
      showStorageModalInlineFeedback(err?.message || String(err), 'danger');
    }
  });

  document.getElementById('btn-storage-save-activate')?.addEventListener('click', async (ev) => {
    const saveBtn = ev.currentTarget as HTMLButtonElement | null;
    if (!win?.StandaloneStorage || (saveBtn && saveBtn.disabled)) return;
    const pathInp = document.getElementById('storage-fsa-full-path-input') as HTMLInputElement | null;
    if (pathInp) {
      writeFsaFullPathHint(pathInp.value);
    }
    const cfg = buildStorageConfigFromModalInputs();
    const persistence = getSelectedVaultPersistenceOptions();
    const hasSessionPin = Boolean(win.StandaloneStorage.hasUnlockedSessionPin?.());
    if (
      (persistence.mode as string) === 'pin' &&
      persistence.masterPin.trim().length < 4 &&
      !hasSessionPin
    ) {
      const pinBox = document.getElementById('storage-vault-pin-box') as HTMLElement | null;
      if (pinBox) pinBox.style.display = 'block';
      showStorageModalInlineFeedback('Le Code PIN maître doit comporter au moins 4 caractères.', 'warning');
      showToast('Le Code PIN maître doit comporter au moins 4 caractères.', 'warning');
      document.getElementById('storage-vault-pin-input')?.focus();
      return;
    }

    const closeStorageModalCleanly = () => {
      clearStorageModalInlineFeedback();
      const modalEl = document.getElementById('modal-storage-security');
      if (modalEl && document.activeElement && modalEl.contains(document.activeElement)) {
        try {
          (document.activeElement as HTMLElement).blur?.();
        } catch {
          // Ignore
        }
      }
      closeModal('modal-storage-security');
    };

    const origHtml = saveBtn ? saveBtn.innerHTML : '';
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.innerHTML = `${clayIconSvg('27B')} Activation...`;
    }

    setStartupDirectoryDegradedDismissed(false);
    void win.StandaloneStorage.prepareFsaUserGestureIfActive?.({ forceManual: true });
    try {
      if (cfg.mode === 'cloud' && cfg.cloud?.provider === 'onedrive') {
        if (cfg.cloud.clientId) {
          writeLocalOneDriveClientId(cfg.cloud.clientId);
        }
        const oState = win.StandaloneStorage.getOneDriveConnectionState?.();
        const typedToken = cfg.cloud.accessToken?.trim() || '';
        if (!typedToken && !oState?.connected && win.StandaloneStorage.activateSavedCloudProvider) {
          const switchedBack = await win.StandaloneStorage.activateSavedCloudProvider(
            'onedrive',
            cfg.cloud.profileId,
            persistence
          );
          if (switchedBack?.activated) {
            reloadActiveAgendaFromOfflineDB();
            updateStorageSecurityUI();
            closeStorageModalCleanly();
            const restoredOd = win.StandaloneStorage.getOneDriveConnectionState?.();
            showToast(
              `Compte Microsoft OneDrive « ${restoredOd?.accountEmail || 'personnel'} » réactivé et synchronisé !`,
              'success'
            );
            return;
          }
        }
        if (typedToken || !oState?.connected) {
          await executeOneDriveConnectOrReconnect({
            isReconnect: Boolean(oState?.connected && oState?.authRenewalRequired),
            forceInteractiveOAuth: false,
            fromStartupModal: false,
          });
          if (win.StandaloneStorage.getOneDriveConnectionState?.()?.connected) {
            closeStorageModalCleanly();
          }
          return;
        }
        const unlockedCfg = win.StandaloneStorage.getUnlockedVaultConfig?.();
        if (
          unlockedCfg?.cloud?.provider === 'onedrive' &&
          cfg.cloud.rootFolderName &&
          cfg.cloud.rootFolderName !== unlockedCfg.cloud.rootFolderName
        ) {
          await win.StandaloneStorage.configureMode(
            {
              mode: 'cloud',
              cloud: {
                ...unlockedCfg.cloud,
                provider: 'onedrive',
                rootFolderName: cfg.cloud.rootFolderName,
                cachedOneDriveRootTarget: null,
              },
            },
            persistence
          );
        }
        reloadActiveAgendaFromOfflineDB();
        updateStorageSecurityUI();
        closeStorageModalCleanly();
        showToast(
          `Compte Microsoft OneDrive « ${oState.accountEmail || 'personnel'} » actif et synchronisé !`,
          'success'
        );
        return;
      }

      if (cfg.mode === 'cloud') {
        const gState = win.StandaloneStorage.getGoogleDriveConnectionState?.();
        const typedToken = cfg.cloud?.accessToken?.trim() || '';
        if (!typedToken && !gState?.connected && win.StandaloneStorage.activateSavedCloudProvider) {
          const switchedBack = await win.StandaloneStorage.activateSavedCloudProvider(
            'gdrive',
            cfg.cloud?.profileId,
            persistence
          );
          if (switchedBack?.activated) {
            reloadActiveAgendaFromOfflineDB();
            updateStorageSecurityUI();
            closeStorageModalCleanly();
            const restoredGd = win.StandaloneStorage.getGoogleDriveConnectionState?.();
            showToast(
              `Compte Google Drive « ${restoredGd?.accountEmail || 'personnel'} » réactivé et synchronisé !`,
              'success'
            );
            return;
          }
        }
        if (typedToken || !gState?.connected) {
          await executeGoogleDriveConnectOrReconnect({
            isReconnect: Boolean(gState?.connected && gState?.authRenewalRequired),
            forceInteractiveOAuth: false,
          });
          if (win.StandaloneStorage.getGoogleDriveConnectionState?.()?.connected) {
            closeStorageModalCleanly();
          }
          return;
        }
        reloadActiveAgendaFromOfflineDB();
        updateStorageSecurityUI();
        closeStorageModalCleanly();
        showToast(
          `Compte Google Drive « ${gState.accountEmail || 'personnel'} » actif et synchronisé !`,
          'success'
        );
        return;
      }

      if (cfg.mode === 'fsa' && !win.StandaloneStorage.getLinkedFsaDirectoryName()) {
        try {
          const res = await win.StandaloneStorage.pickFsaDirectory(persistence);
          setStartupDirectoryDegradedDismissed(false);
          reloadActiveAgendaFromOfflineDB();
          updateStorageSecurityUI();
          closeStorageModalCleanly();
          showToast(`Dossier local "${res.directoryName}" activé et synchronisé !`, 'success');
        } catch (err: any) {
          const failure = buildDirectoryModalFailureFromError(win, err);
          showStorageModalInlineFeedback(failure.leadMessage || 'Activation dossier local non établie.', 'danger');
          openStartupStorageErrorModal(failure);
        }
        return;
      }

      await win.StandaloneStorage.configureMode(cfg, persistence);
      setStartupDirectoryDegradedDismissed(false);
      reloadActiveAgendaFromOfflineDB();
      updateStorageSecurityUI();
      closeStorageModalCleanly();
      const label = win.StandaloneStorage.STORAGE_MODE_LABELS?.[cfg.mode] || cfg.mode;
      showToast(`Mode de stockage « ${label} » enregistré et activé !`, 'success');
    } catch (err: any) {
      if (cfg.mode === 'cloud') {
        showStorageModalInlineFeedback(err?.message || String(err), 'danger');
        updateStorageSecurityUI();
        return;
      }
      const failure = buildDirectoryModalFailureFromError(win, err);
      showStorageModalInlineFeedback(failure.leadMessage || 'Configuration refusée.', 'danger');
      openStartupStorageErrorModal(failure);
    } finally {
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.innerHTML = origHtml;
      }
    }
  });

  document.getElementById('btn-storage-sync-now')?.addEventListener('click', () => {
    void runManualStorageSyncNow();
  });

  document.getElementById('btn-restore-storage-auth')?.addEventListener('click', () => {
    void handleRestoreStorageAuthorization();
  });
  document.getElementById('btn-banner-restore-storage-auth')?.addEventListener('click', () => {
    void handleRestoreStorageAuthorization();
  });

  document.getElementById('btn-storage-reset-vault')?.addEventListener('click', () => {
    openConfirmDeleteModal(
      'Réinitialiser le coffre-fort chiffré et revenir au stockage local universel ? Vos agendas locaux restent intégralement conservés.',
      async () => {
        try {
          await win?.StandaloneStorage?.resetVault?.();
          const pinInp = document.getElementById('storage-vault-pin-input') as HTMLInputElement | null;
          if (pinInp) pinInp.value = '';
          reloadActiveAgendaFromOfflineDB();
          openStorageSecurityModal();
          showToast('Coffre-fort réinitialisé (stockage local universel actif).', 'info');
        } catch (err: any) {
          showToast('Erreur réinitialisation coffre-fort : ' + (err?.message || String(err)), 'danger');
        }
      }
    );
  });

  document.getElementById('form-vault-unlock')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const pinInput = document.getElementById('vault-unlock-pin-input') as HTMLInputElement | null;
    const errEl = document.getElementById('vault-unlock-error-msg');
    const submitBtn = document.getElementById('btn-vault-unlock-submit') as HTMLButtonElement | null;
    if (submitBtn?.disabled) return;
    const pin = pinInput?.value || '';
    const origSubmitHtml = submitBtn ? submitBtn.innerHTML : '';
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.innerHTML = `${clayIconSvg('71B')} Déverrouillage...`;
    }
    try {
      const unlockRes = await win.StandaloneStorage.unlockVaultWithPin(pin, { backgroundSync: true });
      if (pinInput) {
        pinInput.value = '';
        try {
          pinInput.blur();
        } catch {
          // Ignore
        }
      }
      if (errEl) renderPersistentInlineError(errEl, '');
      closeModal('modal-vault-unlock');
      reloadActiveAgendaFromOfflineDB();
      updateStorageSecurityUI();
      updateGoogleSheetsAuthUI();
      void restorePendingFormDraftsAfterBoot();

      if (unlockRes?.fsaNeedsRelink) {
        openStorageSecurityModal();
        selectStorageModeTabUI('fsa');
        showToast(
          "Coffre-fort déverrouillé ! Touchez « 📁 Choisir un dossier... » pour réautoriser l'accès direct sur cette session.",
          'info'
        );
      } else {
        showToast('Coffre-fort déverrouillé !', 'success');
        if (unlockRes?.backgroundSyncPromise) {
          void unlockRes.backgroundSyncPromise.then((bg: any) => {
            reloadActiveAgendaFromOfflineDB();
            updateStorageSecurityUI();
            if (bg?.fsaNeedsRelink) {
              openStorageSecurityModal();
              selectStorageModeTabUI('fsa');
              showToast(
                'Sélectionnez à nouveau votre dossier local pour réactiver la synchronisation directe.',
                'info'
              );
            } else if (bg?.syncError) {
              showToast('Synchronisation distante après déverrouillage : ' + bg.syncError, 'danger');
            }
          });
        }
      }
    } catch (err: any) {
      renderPersistentInlineError(errEl, err?.message || 'Code PIN maître incorrect.');
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = origSubmitHtml;
      }
    }
  });

  document.getElementById('btn-vault-forgot-reset')?.addEventListener('click', () => {
    openConfirmDeleteModal(
      'Code PIN oublié ? Réinitialiser le coffre-fort supprimera uniquement les identifiants chiffrés enregistrés (vos agendas locaux restent intacts). Continuer ?',
      async () => {
        await win?.StandaloneStorage?.resetVault?.();
        closeModal('modal-vault-unlock');
        reloadActiveAgendaFromOfflineDB();
        openStorageSecurityModal();
        showToast(
          'Coffre-fort réinitialisé. Vous pouvez reconfigurer votre mode de stockage.',
          'info'
        );
      }
    );
  });

  document.getElementById('btn-conflict-close-x')?.addEventListener('click', () => {
    win?.StandaloneStorage?.resolveConflict?.('wait_and_retry');
    closeModal('modal-version-conflict');
  });

  document.getElementById('btn-conflict-wait-retry')?.addEventListener('click', () => {
    win?.StandaloneStorage?.resolveConflict?.('wait_and_retry');
    closeModal('modal-version-conflict');
    showToast('Nouvelle tentative programmée après une courte attente…', 'info');
  });

  document.getElementById('btn-conflict-use-remote')?.addEventListener('click', () => {
    win?.StandaloneStorage?.resolveConflict?.('use_remote');
    closeModal('modal-version-conflict');
    showToast("Version de l'autre appareil chargée.", 'info');
  });

  document.getElementById('btn-conflict-duplicate-copy')?.addEventListener('click', () => {
    win?.StandaloneStorage?.resolveConflict?.('duplicate_as_copy');
    closeModal('modal-version-conflict');
    showToast(
      'Version locale sauvegardée en copie sous un nouvel ID (aucun élément perdu).',
      'success'
    );
  });

  document.getElementById('btn-conflict-overwrite-remote')?.addEventListener('click', () => {
    win?.StandaloneStorage?.resolveConflict?.('overwrite_remote');
    closeModal('modal-version-conflict');
    showToast('Votre version locale a remplacé la version distante.', 'success');
  });

  document.getElementById('btn-granular-conflict-close-x')?.addEventListener('click', () => {
    recordGranularConflictDecision('keep_both', true);
  });

  document.getElementById('btn-granular-keep-both')?.addEventListener('click', () => {
    recordGranularConflictDecision('keep_both', false);
  });

  document.getElementById('btn-granular-keep-local')?.addEventListener('click', () => {
    recordGranularConflictDecision('keep_local', false);
  });

  document.getElementById('btn-granular-keep-remote')?.addEventListener('click', () => {
    recordGranularConflictDecision('keep_remote', false);
  });

  registerModalCloseHook((closedModalId) => {
    if (closedModalId === 'modal-granular-sync-conflict' && activeGranularConflictSession) {
      recordGranularConflictDecision('keep_both', true);
    }
  });

  win?.OfflineDB?.setGranularConflictArbitrator?.(openGranularSyncConflictModal);
  win?.StandaloneStorage?.setGranularConflictArbitrator?.(openGranularSyncConflictModal);
  if (win) {
    win.openGranularSyncConflictModal = openGranularSyncConflictModal;
  }
}

interface ActiveGranularConflictSession {
  conflicts: GranularSyncConflictItem[];
  currentIndex: number;
  decisions: Record<string, SyncConflictResolutionChoice>;
  resolve: (decisions: Record<string, SyncConflictResolutionChoice>) => void;
}

let activeGranularConflictSession: ActiveGranularConflictSession | null = null;

function describeConflictKindLabel(kind: GranularSyncConflictItem['kind']): string {
  switch (kind) {
    case 'both_modified_element':
      return 'Élément modifié différemment sur les deux appareils';
    case 'local_deleted_remote_modified_element':
      return "Élément supprimé ici mais modifié sur l'autre appareil";
    case 'remote_deleted_local_modified_element':
      return "Élément modifié ici mais supprimé sur l'autre appareil";
    case 'parent_deleted_child_modified_element':
      return "Élément parent supprimé d'un côté avec sous-élément actif de l'autre";
    case 'agenda_deleted_remotely_local_modified':
      return "Agenda entier supprimé sur l'autre appareil mais modifié hors connexion ici";
    default:
      return 'Modification contradictoire entre appareils';
  }
}

function describeKeepBothLabel(kind: GranularSyncConflictItem['kind']): string {
  switch (kind) {
    case 'both_modified_element':
      return 'Tout conserver sans perte (garder les deux versions avec copie locale)';
    case 'agenda_deleted_remotely_local_modified':
      return "Tout conserver sans perte (restaurer l'agenda modifié)";
    case 'parent_deleted_child_modified_element':
      return 'Tout conserver sans perte (restaurer le parent et ses sous-éléments)';
    default:
      return "Tout conserver sans perte (conserver l'élément modifié)";
  }
}

function renderCurrentGranularConflictStep(): void {
  if (typeof document === 'undefined' || !activeGranularConflictSession) return;
  const { conflicts, currentIndex } = activeGranularConflictSession;
  const item = conflicts[currentIndex];
  if (!item) return;

  const total = conflicts.length;
  const remainingCount = total - currentIndex;

  const counterEl = document.getElementById('granular-conflict-counter');
  if (counterEl) {
    counterEl.textContent = `Conflit ${currentIndex + 1} sur ${total}`;
  }
  const kindEl = document.getElementById('granular-conflict-kind-badge');
  if (kindEl) {
    kindEl.textContent = `${describeConflictKindLabel(item.kind)} — Agenda « ${item.agendaName} »`;
  }
  const titleEl = document.getElementById('granular-conflict-item-title');
  if (titleEl) {
    titleEl.textContent = item.title;
  }
  const localSumEl = document.getElementById('granular-conflict-local-summary');
  if (localSumEl) {
    localSumEl.textContent = item.localSummary;
  }
  const remoteSumEl = document.getElementById('granular-conflict-remote-summary');
  if (remoteSumEl) {
    remoteSumEl.textContent = item.remoteSummary;
  }
  const keepBothLabelEl = document.getElementById('granular-keep-both-label');
  if (keepBothLabelEl) {
    keepBothLabelEl.textContent = describeKeepBothLabel(item.kind);
  }

  const applyAllRow = document.getElementById('granular-conflict-apply-all-row');
  const applyAllCheck = document.getElementById(
    'check-granular-conflict-apply-all'
  ) as HTMLInputElement | null;
  const applyAllLabel = document.getElementById('label-granular-conflict-apply-all');
  if (applyAllRow) {
    if (remainingCount > 1) {
      applyAllRow.style.display = 'flex';
      if (applyAllLabel) {
        applyAllLabel.textContent = `Appliquer ce même choix à tous les cas restants (${remainingCount} conflits)`;
      }
    } else {
      applyAllRow.style.display = 'none';
      if (applyAllCheck) {
        applyAllCheck.checked = false;
      }
    }
  }
}

function recordGranularConflictDecision(
  choice: SyncConflictResolutionChoice,
  forceApplyAll = false
): void {
  const session = activeGranularConflictSession;
  if (!session) {
    closeModal('modal-granular-sync-conflict');
    return;
  }

  const applyAllCheck =
    typeof document !== 'undefined'
      ? (document.getElementById('check-granular-conflict-apply-all') as HTMLInputElement | null)
      : null;
  const applyToAll = forceApplyAll || Boolean(applyAllCheck?.checked);

  if (applyToAll) {
    for (let i = session.currentIndex; i < session.conflicts.length; i++) {
      const c = session.conflicts[i];
      if (c) {
        session.decisions[c.conflictId] = choice;
      }
    }
    activeGranularConflictSession = null;
    if (applyAllCheck) applyAllCheck.checked = false;
    closeModal('modal-granular-sync-conflict');
    session.resolve(session.decisions);
    return;
  }

  const currentItem = session.conflicts[session.currentIndex];
  if (currentItem) {
    session.decisions[currentItem.conflictId] = choice;
  }
  session.currentIndex += 1;

  if (session.currentIndex >= session.conflicts.length) {
    activeGranularConflictSession = null;
    if (applyAllCheck) applyAllCheck.checked = false;
    closeModal('modal-granular-sync-conflict');
    session.resolve(session.decisions);
    return;
  }

  renderCurrentGranularConflictStep();
}

export function openGranularSyncConflictModal(
  conflicts: GranularSyncConflictItem[]
): Promise<Record<string, SyncConflictResolutionChoice>> {
  if (!Array.isArray(conflicts) || conflicts.length === 0 || typeof document === 'undefined') {
    const fallback: Record<string, SyncConflictResolutionChoice> = {};
    for (const c of conflicts || []) {
      fallback[c.conflictId] = 'keep_both';
    }
    return Promise.resolve(fallback);
  }

  const applyAllCheck = document.getElementById(
    'check-granular-conflict-apply-all'
  ) as HTMLInputElement | null;
  if (applyAllCheck) {
    applyAllCheck.checked = false;
  }

  return new Promise<Record<string, SyncConflictResolutionChoice>>((resolve) => {
    activeGranularConflictSession = {
      conflicts: [...conflicts],
      currentIndex: 0,
      decisions: {},
      resolve,
    };
    renderCurrentGranularConflictStep();
    openModal('modal-granular-sync-conflict');
  });
}

let startupDirectoryDegradedDismissed = false;
let startupStorageErrorModalEventsBound = false;
let closingStartupModalAfterAuthGrant = false;

function buildDirectoryModalFailureFromError(
  win: any,
  err: any
): {
  reasonCode: 'permission_denied' | 'gesture_required' | 'user_cancelled' | 'unsupported' | 'error';
  diagnosticTitle: string;
  leadMessage: string;
  diagnosticMessage: string;
} {
  const errName = String(err?.name || '').trim();
  const errCode = String(err?.code || '').trim();
  const errMsg = String(err?.message || err || '').trim();
  const reasonCode: 'permission_denied' | 'gesture_required' | 'user_cancelled' | 'unsupported' | 'error' =
    errName === 'SecurityError' || /user gesture|activation/i.test(errMsg)
      ? 'gesture_required'
      : errName === 'AbortError' || /abort|cancel|annul/i.test(errMsg)
        ? 'user_cancelled'
        : errName === 'NotAllowedError' ||
            errCode === 'FSA_PERMISSION_DENIED' ||
            /notallowed|denied|refus/i.test(errMsg)
          ? 'permission_denied'
          : 'error';
  const folderName = String(win?.StandaloneStorage?.getLinkedFsaDirectoryName?.() || '').trim() || undefined;
  const detail = `${errName ? `${errName}: ` : ''}${errMsg}`;
  if (typeof win?.StandaloneStorage?.buildDirectoryFailureDiagnostic === 'function') {
    return win.StandaloneStorage.buildDirectoryFailureDiagnostic({
      reasonCode,
      folderName,
      detail,
    });
  }
  return {
    reasonCode,
    diagnosticTitle:
      reasonCode === 'permission_denied'
        ? 'Accès au répertoire synchronisé refusé'
        : reasonCode === 'user_cancelled'
          ? 'Sélection ou autorisation du répertoire annulée'
          : 'Échec de connexion au répertoire synchronisé',
    leadMessage:
      "L'accès en lecture/écriture au répertoire n'a pas été accordé. Vos éléments et sous-éléments restent enregistrés en mémoire locale.",
    diagnosticMessage: `Diagnostic : Connexion au répertoire non établie.\nCause précise : ${detail || 'Autorisation non accordée.'}\nMarche à suivre : Cliquez sur « Autoriser l'accès au dossier… » ou fermez cette fenêtre (« × », « Fermer » ou touche Échap) pour travailler en mémoire locale.`,
  };
}

export function isStartupDirectoryDegradedDismissed(): boolean {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  return Boolean(
    startupDirectoryDegradedDismissed || win?.StandaloneStorage?.isDegradedLocalSession?.()
  );
}

export function setStartupDirectoryDegradedDismissed(dismissed: boolean): void {
  startupDirectoryDegradedDismissed = dismissed;
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  win?.StandaloneStorage?.setDegradedLocalSession?.(dismissed);
}

export function openStartupStorageErrorModal(failure: {
  reasonCode?: string;
  diagnosticTitle?: string;
  leadMessage?: string;
  diagnosticMessage?: string;
}): void {
  if (typeof document === 'undefined') return;
  const modalEl = document.getElementById('modal-startup-storage-error');
  const titleEl = document.getElementById('modal-startup-storage-error-title');
  const leadEl = document.getElementById('startup-storage-error-lead');
  const diagEl = document.getElementById('startup-storage-error-diagnostic');
  const feedbackEl = document.getElementById('startup-storage-copy-feedback');
  const isGestureInvite = failure.reasonCode === 'gesture_required';
  if (modalEl) {
    modalEl.dataset.startupMode = isGestureInvite ? 'gesture' : 'error';
  }
  if (titleEl && failure.diagnosticTitle) {
    const rawTitle = failure.diagnosticTitle.replace(/^(?:⚠️|📁)\s*/, '').trim();
    titleEl.textContent = `${isGestureInvite ? '📁' : '⚠️'} ${rawTitle}`;
  }
  if (leadEl && failure.leadMessage) {
    leadEl.textContent = failure.leadMessage;
  }
  if (diagEl && failure.diagnosticMessage) {
    diagEl.textContent = failure.diagnosticMessage;
  }
  if (feedbackEl) {
    feedbackEl.textContent = '';
  }
  openModal('modal-startup-storage-error');
}

export function bindStartupStorageErrorModalEvents(): void {
  if (typeof document === 'undefined' || startupStorageErrorModalEventsBound) return;
  startupStorageErrorModalEventsBound = true;
  const win = typeof window !== 'undefined' ? (window as any) : undefined;

  registerModalCloseHook((modalId) => {
    if (modalId === 'modal-startup-storage-error') {
      if (closingStartupModalAfterAuthGrant) {
        closingStartupModalAfterAuthGrant = false;
        setStartupDirectoryDegradedDismissed(false);
      } else {
        setStartupDirectoryDegradedDismissed(true);
      }
    }
  });

  document.getElementById('btn-copy-startup-storage-error')?.addEventListener('click', async () => {
    const titleEl = document.getElementById('modal-startup-storage-error-title');
    const leadEl = document.getElementById('startup-storage-error-lead');
    const diagEl = document.getElementById('startup-storage-error-diagnostic');
    const feedbackEl = document.getElementById('startup-storage-copy-feedback');
    const parts = [
      (titleEl?.textContent || '').trim(),
      (leadEl?.textContent || '').trim(),
      (diagEl?.textContent || '').trim(),
    ].filter(Boolean);
    const text = parts.join('\n\n').trim();
    if (!text) return;
    let copied = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-9999px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        copied = Boolean(document.execCommand('copy'));
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }
    if (feedbackEl) {
      feedbackEl.textContent = copied
        ? '✓ Message copié dans le presse-papiers'
        : 'Sélectionnez le texte ci-dessus puis Ctrl+C';
    }
  });

  document.getElementById('btn-retry-startup-storage-auth')?.addEventListener('click', async () => {
    if (!win?.StandaloneStorage?.ensureExternalDirectoryOrServerConnected) return;
    // Capture synchrone du geste utilisateur AVANT tout await (W3C FSA / Android SAF)
    setStartupDirectoryDegradedDismissed(false);
    void win.StandaloneStorage.prepareFsaUserGestureIfActive?.({ forceManual: true });
    const feedbackEl = document.getElementById('startup-storage-copy-feedback');
    if (feedbackEl) feedbackEl.textContent = '';
    const res = await win.StandaloneStorage.ensureExternalDirectoryOrServerConnected();
    if (res?.connected) {
      closingStartupModalAfterAuthGrant = true;
      closeModal('modal-startup-storage-error');
      setStartupDirectoryDegradedDismissed(false);
      reloadActiveAgendaFromOfflineDB();
      updateStorageSecurityUI();
      const cb = getUiCoreCallbacks();
      cb.updateHeaderUI?.();
      cb.renderActiveView?.();
      win.PWAManager?.updateHeaderSyncBadge?.();
      showToast(
        `Accès autorisé et synchronisation initiale effectuée (${res.directoryName || 'dossier connecté'}) !`,
        'success'
      );
    } else {
      openStartupStorageErrorModal({
        reasonCode: res?.reasonCode || 'error',
        diagnosticTitle: res?.diagnosticTitle,
        leadMessage: res?.leadMessage,
        diagnosticMessage: res?.errorMessage,
      });
    }
  });

  document.getElementById('btn-startup-google-drive-signin')?.addEventListener('click', async () => {
    try {
      await executeOneClickGoogleWorkspaceSignIn({
        isReconnect: false,
        fromStartupModal: true,
      });
    } catch (err: any) {
      const code = String(err?.code || '');
      if (code === 'OAUTH_POPUP_CLOSED' || code === 'OAUTH_REDIRECT_IN_PROGRESS') return;
      showToast(err?.message || String(err), 'danger');
    }
  });

  document.getElementById('btn-startup-onedrive-signin')?.addEventListener('click', async () => {
    const oState = win?.StandaloneStorage?.getOneDriveConnectionState?.();
    const isReconnect = Boolean(oState?.connected && oState?.authRenewalRequired);
    try {
      await executeOneDriveConnectOrReconnect({
        isReconnect,
        forceInteractiveOAuth: true,
        fromStartupModal: true,
      });
    } catch (err: any) {
      const code = String(err?.code || '');
      if (code === 'OAUTH_POPUP_CLOSED' || code === 'OAUTH_REDIRECT_IN_PROGRESS') return;
      showToast(err?.message || String(err), 'danger');
    }
  });
}

registerUiCoreCallbacks({
  updateStorageSecurityUI,
  getSelectedVaultPersistenceOptions,
  openStartupStorageErrorModal,
});
