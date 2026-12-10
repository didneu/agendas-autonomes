/**
 * @file pwaManager.ts
 * @description Gestionnaire autonome et strictement découplé des 2 indicateurs d'en-tête (v1.8.0.8) :
 * 1. `#btn-header-auth` (Connexion / Accès source) :
 *    - Rouge (`is-auth-disconnected`) : non connecté (aucun dossier lié, coffre PIN verrouillé, jeton expiré ou erreur d'accès).
 *    - Orange (`is-auth-connecting`) + animation rotative : connexion ou déverrouillage en cours.
 *    - Vert (`is-auth-ok`) : connecté (source accessible et déverrouillée).
 *    - Jamais affecté par une lecture/écriture de fichiers ordinaire (`is-io-active`).
 * 2. `#header-sync-badge` (Synchronisation des données) :
 *    - Rouge (`sync-unsynced`) : non synchronisé (aucun dossier connecté, modifications en attente, hors-ligne ou conflit).
 *    - Orange (`is-io-active`) + animation rotative : synchronisation / lecture-écriture en cours.
 *    - Vert (`sync-online sync-ok`) : synchronisation réalisée (données à jour et synchronisées).
 */

import { appActivityTracker } from './activityTracker.ts';
import { readFsaFullPathHint } from './logic.ts';
import { STORAGE_MODE_LABELS, storageEngine } from './standaloneCore.ts';
import { clayIconSvg } from './ui/core/clay3dIcons.ts';
import {
  CloudRestStorageAdapter,
  FsaStorageAdapter,
  type StorageMode,
  type StorageSyncStatus,
  type StorageVaultConfig,
} from './storageEngine.ts';

export const ACTIVE_IO_TOOLTIP = 'Lecture/Écriture en cours...';

export interface HeaderAuthTooltipDetails {
  connected: boolean;
  statusDetail?: string;
  mode: StorageMode;
  modeLabel: string;
  folderName: string;
  fullPath: string;
}

function extractUrlFolderAndFullPath(
  rawUrl: string,
  stripTrailingScriptName?: string
): { folderName: string; fullPath: string } {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return { folderName: '', fullPath: '' };
  }
  try {
    const u = new URL(trimmed);
    const segments = u.pathname
      .split('/')
      .map((s) => {
        try {
          return decodeURIComponent(s.trim());
        } catch {
          return s.trim();
        }
      })
      .filter(Boolean);
    if (
      stripTrailingScriptName &&
      segments.length > 0 &&
      segments[segments.length - 1].toLowerCase() === stripTrailingScriptName.toLowerCase()
    ) {
      segments.pop();
    }
    const folderName = segments.length > 0 ? segments[segments.length - 1] : u.host;
    return { folderName, fullPath: trimmed };
  } catch {
    const parts = trimmed.replace(/[?#].*$/, '').split('/').filter(Boolean);
    if (
      stripTrailingScriptName &&
      parts.length > 0 &&
      parts[parts.length - 1].toLowerCase() === stripTrailingScriptName.toLowerCase()
    ) {
      parts.pop();
    }
    return {
      folderName: parts.length > 0 ? parts[parts.length - 1] : trimmed,
      fullPath: trimmed,
    };
  }
}

export function resolveStorageLocationDetails(
  modeInput: StorageMode | { mode?: StorageMode } | null | undefined,
  unlockedCfgOrWin?: StorageVaultConfig | Record<string, any> | null
): { folderName: string; fullPath: string } {
  const mode: StorageMode =
    typeof modeInput === 'string' ? modeInput : (modeInput?.mode as StorageMode) || 'fsa';
  const active = storageEngine.getActiveAdapter();

  const passedWin =
    unlockedCfgOrWin && typeof unlockedCfgOrWin === 'object' && 'StandaloneStorage' in unlockedCfgOrWin
      ? (unlockedCfgOrWin as { StandaloneStorage?: Record<string, any> })
      : typeof window !== 'undefined'
        ? (window as unknown as { StandaloneStorage?: Record<string, any> })
        : undefined;

  const explicitCfg =
    unlockedCfgOrWin &&
    typeof unlockedCfgOrWin === 'object' &&
    !('StandaloneStorage' in unlockedCfgOrWin)
      ? (unlockedCfgOrWin as StorageVaultConfig)
      : null;

  const cfg: any =
    explicitCfg ??
    passedWin?.StandaloneStorage?.getActiveConfigSnapshot?.() ??
    storageEngine.vault.getUnlockedConfig();

  if (mode === 'fsa') {
    const adapterDirName =
      active instanceof FsaStorageAdapter ? String(active.getDirectoryName() || '').trim() : '';
    let winDirName = '';
    try {
      winDirName = String(
        passedWin?.StandaloneStorage?.getLinkedFsaDirectoryName?.() || ''
      ).trim();
    } catch {
      winDirName = '';
    }
    const folderName = adapterDirName || winDirName;
    const fullPath = readFsaFullPathHint();
    return { folderName, fullPath };
  }

  if (mode === 'php') {
    const phpUrl = String(cfg?.php?.bridgeUrl || cfg?.php?.endpointUrl || '').trim();
    return extractUrlFolderAndFullPath(phpUrl, 'storage_bridge.php');
  }

  if (mode === 'webdav') {
    return extractUrlFolderAndFullPath(String(cfg?.webdav?.baseUrl || '').trim());
  }

  if (mode === 'cloud') {
    const activeCloudSnap =
      active instanceof CloudRestStorageAdapter ? active.getCloudConfigSnapshot() : null;
    const isOneDrive =
      cfg?.cloud?.provider === 'onedrive' ||
      (!cfg?.cloud?.provider && activeCloudSnap?.provider === 'onedrive');
    const gdriveMeta = storageEngine.getGoogleDriveSessionMeta();
    const onedriveMeta = storageEngine.getOneDriveSessionMeta();
    const provider = isOneDrive ? 'Microsoft OneDrive' : 'Google Drive';
    const rawPath = String(
      cfg?.cloud?.rootFolderPath ||
        cfg?.cloud?.rootFolderName ||
        (active instanceof CloudRestStorageAdapter ? active.getResolvedRootFolderName() : '') ||
        (isOneDrive ? onedriveMeta?.rootFolderName : gdriveMeta?.rootFolderName) ||
        ''
    ).trim();
    const cleanPath = rawPath.replace(/^\/+|\/+$/g, '') || 'MesAgendasAutonomes';
    const cachedRootTarget = isOneDrive
      ? cfg?.cloud?.cachedOneDriveRootTarget ??
        (active instanceof CloudRestStorageAdapter ? active.getCachedOneDriveRootTarget() : null) ??
        onedriveMeta?.cachedRootTarget ??
        null
      : null;
    const segments = cleanPath.split('/').filter(Boolean);
    const folderName =
      (cachedRootTarget?.kind === 'driveItem' && cachedRootTarget.folderName
        ? cachedRootTarget.folderName
        : segments[segments.length - 1]) || cleanPath;
    const accountEmail = String(
      cfg?.cloud?.accountEmail ||
        (active instanceof CloudRestStorageAdapter ? active.getConnectedAccountEmail() : '') ||
        (isOneDrive ? onedriveMeta?.accountEmail : gdriveMeta?.accountEmail) ||
        ''
    ).trim();
    const sharedPart =
      cachedRootTarget?.kind === 'driveItem' && cachedRootTarget.isShared
        ? ' · dossier partagé'
        : '';
    const accountPart = accountEmail ? ` · ${accountEmail}` : '';
    const resourceUrl =
      isOneDrive && cachedRootTarget?.kind === 'driveItem'
        ? `https://graph.microsoft.com/v1.0/drives/${cachedRootTarget.driveId}/items/${cachedRootTarget.itemId}`
        : isOneDrive
          ? `https://graph.microsoft.com/v1.0/me/drive/root:/${cleanPath}`
          : `https://www.googleapis.com/drive/v3/${cleanPath}`;
    const fullPath = `${resourceUrl} (${provider}${sharedPart}${accountPart})`;
    return { folderName, fullPath };
  }

  return { folderName: '', fullPath: '' };
}

export function formatHeaderAuthTooltip(details: HeaderAuthTooltipDetails): string {
  const statePart = details.connected ? 'Connecté' : 'Non connecté';

  const folder = details.folderName.trim();
  const fullPath = details.fullPath.trim();

  let locationPart = '';
  if (folder && fullPath) {
    locationPart = `Dossier : ${folder} — Chemin : ${fullPath}`;
  } else if (folder) {
    locationPart = `Dossier : ${folder}`;
  } else if (fullPath) {
    locationPart = `Chemin : ${fullPath}`;
  } else {
    locationPart = `Aucun dossier lié (${details.modeLabel})`;
  }

  const detailSuffix =
    !details.connected && details.statusDetail ? ` (${details.statusDetail})` : '';

  return `${statePart} — ${locationPart}${detailSuffix}`;
}

const SYNC_ARROWS_SVG = clayIconSvg('4B', { viewBox24: true });

export function updateHeaderSyncBadge(statusOverride?: StorageSyncStatus): void {
  if (typeof document === 'undefined') return;

  const badges =
    typeof document.querySelectorAll === 'function'
      ? Array.from(
          new Set(document.querySelectorAll<HTMLElement>('.header-sync-badge, #header-sync-badge'))
        )
      : [];
  const headerAuthBtn = document.getElementById('btn-header-auth');

  const win =
    typeof window !== 'undefined'
      ? (window as unknown as {
          OfflineDB?: {
            getSyncHealth?: () => { localSaveOk: boolean; lastLocalSaveError: string | null };
          };
          StandaloneStorage?: {
            STORAGE_MODE_LABELS?: Record<string, string>;
            getStatus?: () => StorageSyncStatus;
            getVaultSummary?: () => { locked: boolean };
            isFsaDirectoryAuthorized?: () => boolean;
            getActiveConfigSnapshot?: () => { cloud?: { provider?: string } } | null;
          };
        })
      : undefined;

  const st = statusOverride ?? win?.StandaloneStorage?.getStatus?.() ?? storageEngine.getStatus();
  const vaultSummary =
    win?.StandaloneStorage?.getVaultSummary?.() ?? storageEngine.vault.getStateSummary();
  const activity = appActivityTracker.getSnapshot();
  // Animation uniquement lors d'une lecture ('read') et/ou écriture ('write') réelle sur les fichiers de données
  const isFileIoActive = Boolean(activity.ioActive);

  const fsaAuthorized = Boolean(
    st.fsaDirectoryAuthorized ??
      (st.mode === 'fsa' &&
        (win?.StandaloneStorage?.isFsaDirectoryAuthorized?.() ??
          storageEngine.isFsaDirectoryAuthorized()))
  );

  const localHealth = win?.OfflineDB?.getSyncHealth?.() || {
    localSaveOk: true,
    lastLocalSaveError: null,
  };

  const modeLabel =
    win?.StandaloneStorage?.STORAGE_MODE_LABELS?.[st.mode] ||
    STORAGE_MODE_LABELS[st.mode] ||
    st.mode;

  const isFsaMode = st.mode === 'fsa';
  const isCacheOnlyMode = st.mode === 'browser';
  const sourceDirectAccessible = isFsaMode
    ? fsaAuthorized && !st.authRenewalRequired
    : !isCacheOnlyMode && !st.authRenewalRequired && !st.usingOfflineFallback && st.online !== false;

  const isAccessError = Boolean(
    !localHealth.localSaveOk ||
      st.badgeCode === 'auth_or_config_error' ||
      (!sourceDirectAccessible && st.badgeColor === 'red' && st.badgeCode !== 'conflict_pending')
  );

  const isAccessNotConnected =
    isAccessError ||
    Boolean(
      vaultSummary.locked ||
        st.authRenewalRequired ||
        isCacheOnlyMode ||
        st.usingOfflineFallback ||
        (isFsaMode && !fsaAuthorized) ||
        !sourceDirectAccessible
    );

  const isAccessOk = !isAccessNotConnected;

  // --- 1. État dédié exclusivement à la SYNCHRONISATION des données (#header-sync-badge) ---
  const hasPendingData = Boolean(
    st.hasPendingWrites || (st.pendingCount && st.pendingCount > 0) || st.badgeCode === 'offline_pending'
  );
  const hasSyncFailureOrConflict = Boolean(
    !localHealth.localSaveOk ||
      st.badgeCode === 'conflict_pending' ||
      st.badgeColor === 'red' ||
      Boolean(st.lastError)
  );

  let syncCssClass: 'sync-online' | 'sync-unsynced' = 'sync-online';
  let syncLevel: 'online' | 'unsynced' = 'online';
  let syncTooltip = 'Données à jour et synchronisées';

  if (hasSyncFailureOrConflict) {
    syncCssClass = 'sync-unsynced';
    syncLevel = 'unsynced';
    const errDetail = localHealth.lastLocalSaveError || st.lastError || st.badgeLabel || 'Échec ou conflit';
    syncTooltip =
      st.badgeCode === 'conflict_pending'
        ? `Conflit de révision : ${errDetail}`
        : `Échec synchro : ${errDetail}`;
  } else if (st.mode === 'cloud' && st.authRenewalRequired) {
    syncCssClass = 'sync-unsynced';
    syncLevel = 'unsynced';
    const activeAdapterNow = storageEngine.getActiveAdapter();
    const isOneDriveAuthExpired =
      win?.StandaloneStorage?.getActiveConfigSnapshot?.()?.cloud?.provider === 'onedrive' ||
      (activeAdapterNow instanceof CloudRestStorageAdapter &&
        activeAdapterNow.getCloudConfigSnapshot().provider === 'onedrive') ||
      storageEngine.vault.getUnlockedConfig()?.cloud?.provider === 'onedrive';
    syncTooltip =
      st.authRenewalMessage ||
      (isOneDriveAuthExpired
        ? 'Jeton Microsoft OneDrive expiré — modifications conservées localement (cliquez pour reconnecter)'
        : 'Jeton Google Drive expiré — modifications conservées localement (cliquez pour reconnecter)');
  } else if (hasPendingData) {
    syncCssClass = 'sync-unsynced';
    syncLevel = 'unsynced';
    syncTooltip =
      st.pendingCount && st.pendingCount > 0
        ? `Non synchronisé — modifications en attente (${st.pendingCount})`
        : 'Non synchronisé — modifications en attente hors-ligne';
  } else if (st.mode === 'cloud' && (st.online === false || st.usingOfflineFallback)) {
    syncCssClass = 'sync-unsynced';
    syncLevel = 'unsynced';
    syncTooltip = 'Non synchronisé — mode hors-ligne';
  } else if (!isAccessOk) {
    syncCssClass = 'sync-unsynced';
    syncLevel = 'unsynced';
    syncTooltip = 'Non synchronisé — aucun dossier connecté';
  } else {
    syncCssClass = 'sync-online';
    syncLevel = 'online';
    syncTooltip = 'Données à jour et synchronisées';
  }

  const manualSyncLock = Boolean(
    (win as unknown as { __isManualSyncInFlight?: boolean } | undefined)?.__isManualSyncInFlight
  );
  const isSyncOperationActive = Boolean(activity.hourglassActive && activity.hourglassKind === 'sync');

  for (const badge of badges) {
    const isBadgeBusy =
      isFileIoActive || isSyncOperationActive || manualSyncLock || badge.dataset?.manualSyncLock === '1';

    badge.classList.remove(
      'sync-online',
      'sync-ok',
      'sync-local',
      'sync-unsynced',
      'sync-offline',
      'sync-busy',
      'sync-error',
      'is-hourglass-busy'
    );

    const activeBadgeTip = isBadgeBusy ? ACTIVE_IO_TOOLTIP : syncTooltip;
    if (isBadgeBusy) {
      if (!badge.classList.contains('is-io-active')) {
        badge.classList.add('is-io-active');
      }
      badge.setAttribute('data-sync-level', 'busy');
      badge.setAttribute('aria-busy', 'true');
    } else {
      badge.classList.remove('is-io-active');
      badge.setAttribute('aria-busy', 'false');
      if (syncCssClass === 'sync-online') {
        badge.classList.add('sync-online', 'sync-ok');
        badge.setAttribute('data-sync-level', 'online');
      } else {
        badge.classList.add(syncCssClass);
        badge.setAttribute('data-sync-level', syncLevel);
      }
    }
    badge.setAttribute('aria-label', activeBadgeTip);
    if (badge.getAttribute('data-touch-tooltip') !== null) {
      badge.setAttribute('data-touch-tooltip', activeBadgeTip);
    } else {
      badge.title = activeBadgeTip;
    }

    let dotEl = badge.querySelector('.sync-status-dot') as HTMLElement | null;
    const legacyLabelEl = badge.querySelector('.sync-status-label');
    if (legacyLabelEl) {
      legacyLabelEl.remove();
    }
    if (!dotEl) {
      badge.textContent = '';
      dotEl = document.createElement('span');
      dotEl.className = 'sync-status-dot';
      dotEl.setAttribute('aria-hidden', 'true');
      if ('innerHTML' in dotEl) {
        dotEl.innerHTML = SYNC_ARROWS_SVG;
      }
      badge.append(dotEl);
    } else if ('innerHTML' in dotEl && !dotEl.innerHTML.includes('<svg')) {
      dotEl.innerHTML = SYNC_ARROWS_SVG;
    }
  }

  // --- 2. État dédié exclusivement à la CONNEXION & ACCÈS source (#btn-header-auth) ---
  if (headerAuthBtn) {
    headerAuthBtn.classList.remove('is-io-active', 'is-hourglass-busy', 'sync-busy', 'is-auth-warning');

    const isAuthConnecting = Boolean(
      (activity.hourglassActive &&
        (activity.hourglassKind === 'connect' || activity.hourglassKind === 'unlock')) ||
        (headerAuthBtn as HTMLElement).dataset?.authConnecting === '1'
    );

    if (isAuthConnecting) {
      headerAuthBtn.classList.add('is-auth-connecting');
      headerAuthBtn.classList.remove('is-auth-ok', 'is-auth-disconnected');
      headerAuthBtn.setAttribute('aria-busy', 'true');
    } else {
      headerAuthBtn.classList.remove('is-auth-connecting');
      headerAuthBtn.setAttribute('aria-busy', 'false');
      headerAuthBtn.classList.toggle('is-auth-ok', isAccessOk);
      headerAuthBtn.classList.toggle('is-auth-disconnected', !isAccessOk);
    }

    let statusDetail: string | undefined;
    if (!isAccessOk) {
      if (isAccessError) {
        statusDetail = 'accès indisponible';
      } else if (vaultSummary.locked) {
        statusDetail = 'coffre PIN verrouillé';
      } else if (st.authRenewalRequired) {
        statusDetail = 'autorisation requise';
      } else if (isCacheOnlyMode) {
        statusDetail = 'cache local navigateur';
      } else if (st.usingOfflineFallback && st.online === false) {
        statusDetail = 'hors-ligne';
      }
    }

    const loc = resolveStorageLocationDetails(st.mode);
    const authTitle = isAuthConnecting
      ? 'Connexion en cours...'
      : formatHeaderAuthTooltip({
          connected: isAccessOk,
          statusDetail,
          mode: st.mode,
          modeLabel,
          folderName: loc.folderName,
          fullPath: loc.fullPath,
        });

    if (typeof headerAuthBtn.getAttribute === 'function' && headerAuthBtn.getAttribute('data-touch-tooltip') !== null) {
      headerAuthBtn.setAttribute('data-touch-tooltip', authTitle);
      const liveTouchTip =
        typeof document.querySelector === 'function'
          ? document.querySelector<HTMLElement>('.floating-touch-tooltip.is-visible')
          : null;
      if (liveTouchTip) {
        liveTouchTip.textContent = authTitle;
      }
    } else {
      headerAuthBtn.title = authTitle;
    }
    headerAuthBtn.setAttribute('aria-label', authTitle);
  }
}

export interface BeforeInstallPromptEventLike extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform?: string }>;
}

export interface PwaInstallStateSnapshot {
  protocol: string;
  isStandalone: boolean;
  canPromptNativeInstall: boolean;
  isIosSafari: boolean;
  isEmbeddedIframe: boolean;
  isOfflineSwSupported: boolean;
  offlineSwReady: boolean;
  online: boolean;
  appUrl: string;
}

let deferredInstallPromptEvent: BeforeInstallPromptEventLike | null = null;
let pwaAppInstalledSessionFlag = false;
let offlineServiceWorkerReadyFlag = false;
let pwaInstallGuideExpanded = false;
let pwaCopyUrlFeedbackTimer: ReturnType<typeof setTimeout> | null = null;
let pwaCopyUrlFeedbackText = '';

export function canRegisterOfflineServiceWorker(
  locOverride?: { protocol?: string; hostname?: string } | null,
  navOverride?: { serviceWorker?: unknown } | null
): boolean {
  const nav =
    navOverride ?? (typeof navigator !== 'undefined' ? (navigator as { serviceWorker?: unknown }) : null);
  if (!nav || !('serviceWorker' in nav) || !nav.serviceWorker) {
    return false;
  }
  const winObj = typeof window !== 'undefined' ? (window as unknown as Record<string, unknown>) : null;
  const loc = locOverride ?? (winObj?.location as { protocol?: string; hostname?: string } | undefined);
  if (!loc) return false;
  const protocol = String(loc.protocol || '').toLowerCase();
  if (protocol === 'file:') return false;
  if (protocol === 'https:') return true;
  if (protocol === 'http:') {
    const host = String(loc.hostname || '').toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host.endsWith('.localhost');
  }
  return false;
}

export function detectIosInstallableBrowser(
  userAgentOverride?: string,
  platformOverride?: string,
  maxTouchPointsOverride?: number
): boolean {
  const nav =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & { standalone?: boolean })
      : undefined;
  const ua = String(userAgentOverride ?? nav?.userAgent ?? '').toLowerCase();
  const platform = String(platformOverride ?? nav?.platform ?? '');
  const touchPoints = Number(maxTouchPointsOverride ?? nav?.maxTouchPoints ?? 0);
  const isAppleHandheld =
    /iphone|ipad|ipod/.test(ua) || (platform === 'MacIntel' && touchPoints > 1);
  return isAppleHandheld;
}

export function detectStandaloneDisplayMode(): boolean {
  if (pwaAppInstalledSessionFlag) return true;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    try {
      if (
        window.matchMedia('(display-mode: standalone)').matches ||
        window.matchMedia('(display-mode: window-controls-overlay)').matches
      ) {
        return true;
      }
    } catch {
      // ignore matchMedia error
    }
  }
  if (typeof navigator !== 'undefined') {
    const navAny = navigator as unknown as { standalone?: boolean };
    if (navAny.standalone === true) return true;
  }
  return false;
}

export function getPwaInstallState(): PwaInstallStateSnapshot {
  const hasWin = typeof window !== 'undefined';
  const protocol = hasWin ? String(window.location?.protocol || '') : '';
  const appUrl = hasWin ? String(window.location?.href || '').split('#')[0] : '';
  let isEmbeddedIframe = false;
  if (hasWin) {
    try {
      isEmbeddedIframe = Boolean(window.top && window.self !== window.top);
    } catch {
      isEmbeddedIframe = true;
    }
  }
  const isStandalone = detectStandaloneDisplayMode();
  const isOfflineSwSupported = canRegisterOfflineServiceWorker();
  const swControllerPresent = Boolean(
    isOfflineSwSupported &&
      typeof navigator !== 'undefined' &&
      navigator.serviceWorker &&
      navigator.serviceWorker.controller
  );
  const online = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
  return {
    protocol,
    isStandalone,
    canPromptNativeInstall: !isStandalone && Boolean(deferredInstallPromptEvent),
    isIosSafari: !isStandalone && detectIosInstallableBrowser(),
    isEmbeddedIframe,
    isOfflineSwSupported,
    offlineSwReady: offlineServiceWorkerReadyFlag || swControllerPresent,
    online,
    appUrl,
  };
}

export function setDeferredInstallPromptForTesting(
  ev: BeforeInstallPromptEventLike | null,
  options?: { installed?: boolean; swReady?: boolean; guideOpen?: boolean }
): void {
  deferredInstallPromptEvent = ev;
  if (typeof options?.installed === 'boolean') {
    pwaAppInstalledSessionFlag = options.installed;
  }
  if (typeof options?.swReady === 'boolean') {
    offlineServiceWorkerReadyFlag = options.swReady;
  }
  if (typeof options?.guideOpen === 'boolean') {
    pwaInstallGuideExpanded = options.guideOpen;
  }
  syncPwaInstallUi();
}

export async function triggerPwaInstallPrompt(): Promise<boolean> {
  if (!deferredInstallPromptEvent) return false;
  const promptEv = deferredInstallPromptEvent;
  try {
    await promptEv.prompt();
    const choice = await promptEv.userChoice;
    if (choice?.outcome === 'accepted') {
      pwaAppInstalledSessionFlag = true;
      deferredInstallPromptEvent = null;
      pwaInstallGuideExpanded = false;
      syncPwaInstallUi();
      return true;
    }
  } catch {
    // ignore prompt dismissal error
  }
  syncPwaInstallUi();
  return false;
}

function isWarmableSameOriginUrl(parsed: URL, origin: string): boolean {
  if (parsed.origin !== origin) return false;
  if (parsed.pathname.startsWith('/api/')) return false;
  if (
    parsed.pathname === '/storage_bridge.php' ||
    parsed.pathname.endsWith('/storage_bridge.php')
  ) {
    if (
      parsed.pathname.startsWith('/public/') ||
      /[?&](?:import|raw)(?:=|&|$)/.test(parsed.search || '')
    ) {
      return true;
    }
    return false;
  }
  return true;
}

function collectSameOriginWarmupUrls(): string[] {
  if (typeof window === 'undefined' || typeof document === 'undefined') return [];
  const origin = window.location.origin;
  if (!origin || origin === 'null') return [];
  const urls = new Set<string>([
    new URL('./', window.location.href).href,
    new URL('./index.html', window.location.href).href,
    new URL('./manifest.webmanifest', window.location.href).href,
    new URL('./docs/mode-d-emploi.html', window.location.href).href,
  ]);

  try {
    if (typeof performance !== 'undefined' && typeof performance.getEntriesByType === 'function') {
      const entries = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
      for (const entry of entries) {
        if (!entry?.name) continue;
        const parsed = new URL(entry.name, origin);
        if (isWarmableSameOriginUrl(parsed, origin)) {
          urls.add(parsed.href);
        }
      }
    }
  } catch {
    // ignore performance entries error
  }

  try {
    const assetNodes = document.querySelectorAll<HTMLElement>('[src], link[href]');
    for (const node of Array.from(assetNodes)) {
      const rawRef = node.getAttribute('src') || node.getAttribute('href') || '';
      if (!rawRef || rawRef.startsWith('data:') || rawRef.startsWith('blob:')) continue;
      const parsed = new URL(rawRef, window.location.href);
      if (isWarmableSameOriginUrl(parsed, origin)) {
        urls.add(parsed.href);
      }
    }
  } catch {
    // ignore DOM scan error
  }

  return Array.from(urls);
}

function postWarmupUrlsToWorker(worker: ServiceWorker | null | undefined): void {
  if (!worker || typeof worker.postMessage !== 'function') return;
  const urls = collectSameOriginWarmupUrls();
  if (urls.length === 0) return;
  try {
    worker.postMessage({ type: 'WARM_OFFLINE_CACHE', urls });
  } catch {
    // ignore postMessage error
  }
}

export async function registerOfflineServiceWorker(): Promise<boolean> {
  if (!canRegisterOfflineServiceWorker()) return false;
  try {
    if (
      typeof performance !== 'undefined' &&
      typeof performance.setResourceTimingBufferSize === 'function'
    ) {
      performance.setResourceTimingBufferSize(1000);
    }
  } catch {
    // ignore buffer resize error
  }
  try {
    const swUrl = new URL('./sw.js', window.location.href).href;
    const registration = await navigator.serviceWorker.register(swUrl, { scope: './' });
    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      void registration.update?.().catch(() => {});
    }

    const markReadyAndWarm = (sw: ServiceWorker | null | undefined) => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        offlineServiceWorkerReadyFlag = true;
      }
      postWarmupUrlsToWorker(sw);
      syncPwaInstallUi();
    };

    if (registration.active) {
      markReadyAndWarm(registration.active);
    }

    const watchInstalling = (candidate: ServiceWorker | null | undefined) => {
      if (!candidate) return;
      candidate.addEventListener('statechange', () => {
        if (candidate.state === 'activated') {
          markReadyAndWarm(candidate);
        }
      });
    };

    watchInstalling(registration.installing);
    watchInstalling(registration.waiting);
    registration.addEventListener('updatefound', () => {
      watchInstalling(registration.installing);
    });

    void navigator.serviceWorker.ready
      .then((readyReg) => {
        markReadyAndWarm(readyReg.active || navigator.serviceWorker.controller);
      })
      .catch(() => {});

    return true;
  } catch {
    return false;
  }
}

async function copyAppUrlForInstall(): Promise<void> {
  const urlToCopy = getPwaInstallState().appUrl;
  if (!urlToCopy) return;
  let copied = false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(urlToCopy);
      copied = true;
    }
  } catch {
    copied = false;
  }
  if (!copied && typeof document !== 'undefined') {
    try {
      const ta = document.createElement('textarea');
      ta.value = urlToCopy;
      ta.setAttribute('readonly', 'true');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      copied = document.execCommand('copy');
      ta.remove();
    } catch {
      copied = false;
    }
  }
  pwaCopyUrlFeedbackText = copied ? '✓ Adresse copiée' : urlToCopy;
  if (pwaCopyUrlFeedbackTimer) clearTimeout(pwaCopyUrlFeedbackTimer);
  pwaCopyUrlFeedbackTimer = setTimeout(() => {
    pwaCopyUrlFeedbackText = '';
    syncPwaInstallUi();
  }, 3500);
  syncPwaInstallUi();
}

function buildPwaBannerMarkup(
  state: PwaInstallStateSnapshot,
  variant: 'menu' | 'storage'
): string {
  const installIcon = clayIconSvg('60B', { size: 18 });
  const copyIcon = clayIconSvg('72B', { size: 16 });
  const checkIcon = clayIconSvg('40B', { size: 18 });
  const idPrefix = variant === 'menu' ? 'pwa-menu' : 'pwa-storage';

  if (state.isStandalone) {
    return `<div class="pwa-install-row is-standalone-ready">
      <div class="pwa-install-info">
        <span class="pwa-install-icon" aria-hidden="true">${checkIcon}</span>
        <div class="pwa-install-text">
          <strong>${
            state.online
              ? 'Application installée sur cet appareil — Prête pour le mode avion'
              : 'Mode avion / hors-ligne actif — Application autonome opérationnelle'
          }</strong>
          <span>Le moteur JavaScript et vos éléments locaux démarrent sans réseau ; la synchronisation reprendra dès le retour de la connexion.</span>
        </div>
      </div>
    </div>`;
  }

  const swBadgeHtml = !state.online
    ? '<span class="pwa-offline-pill is-offline">Mode hors-ligne actif</span>'
    : state.offlineSwReady
      ? '<span class="pwa-offline-pill is-ready">✓ Cache mode avion prêt</span>'
      : '<span class="pwa-offline-pill is-pending">Cache hors-ligne actif</span>';

  let actionBtnHtml = '';
  if (state.canPromptNativeInstall) {
    actionBtnHtml = `<button type="button" class="btn btn-primary btn-sm pwa-install-cta-btn" id="${
      variant === 'menu' ? 'btn-pwa-install-app' : 'btn-storage-pwa-install-app'
    }" data-pwa-action="install">${installIcon} Installer l'application</button>`;
  } else if (state.isIosSafari) {
    actionBtnHtml = `<button type="button" class="btn btn-primary btn-sm pwa-install-cta-btn" id="${idPrefix}-btn-guide" data-pwa-action="toggle-guide" aria-expanded="${
      pwaInstallGuideExpanded ? 'true' : 'false'
    }">${installIcon} Installer sur iPhone / iPad</button>`;
  } else {
    actionBtnHtml = `<button type="button" class="btn btn-primary btn-sm pwa-install-cta-btn" id="${idPrefix}-btn-guide" data-pwa-action="toggle-guide" aria-expanded="${
      pwaInstallGuideExpanded ? 'true' : 'false'
    }">${installIcon} Installer (PC / Smartphone)</button>`;
  }

  let guideHtml = '';
  if (!state.canPromptNativeInstall && pwaInstallGuideExpanded) {
    if (state.isIosSafari) {
      guideHtml = `<div class="pwa-install-guide-box" role="region" aria-label="Guide d'installation iPhone et iPad">
        <div class="pwa-install-guide-head">
          <strong>Installer sur l'écran d'accueil (iPhone / iPad — Mode Avion)</strong>
          <button type="button" class="pwa-guide-close-btn" data-pwa-action="close-guide" aria-label="Fermer l'aide d'installation" title="Fermer">×</button>
        </div>
        <ol class="pwa-install-steps">
          <li>Touchez le bouton <strong>Partager</strong> dans la barre de Safari${
            state.isEmbeddedIframe ? " (après avoir ouvert l'adresse directe hors de l'aperçu)" : ''
          }.</li>
          <li>Choisissez <strong>« Sur l'écran d'accueil »</strong> puis <strong>Ajouter</strong> : l'icône lancera vos agendas et le JavaScript même en <strong>mode avion</strong>.</li>
        </ol>
      </div>`;
    } else {
      const stepOne = state.isEmbeddedIframe
        ? "Ouvrez l'adresse directe de votre application publiée dans un onglet <strong>Chrome</strong>, <strong>Edge</strong> ou <strong>Safari</strong> (les navigateurs désactivent l'installation directe à l'intérieur d'un cadre d'aperçu)."
        : "Dans <strong>Chrome</strong> ou <strong>Edge</strong>, cliquez sur l'icône d'installation de la barre d'adresse (ou menu <strong>⋮ ➔ Installer l'application / Ajouter à l'écran d'accueil</strong> sur smartphone).";
      guideHtml = `<div class="pwa-install-guide-box" role="region" aria-label="Guide d'installation hors-ligne">
        <div class="pwa-install-guide-head">
          <strong>Installer sur PC, Mac ou Smartphone pour le mode avion</strong>
          <button type="button" class="pwa-guide-close-btn" data-pwa-action="close-guide" aria-label="Fermer l'aide d'installation" title="Fermer">×</button>
        </div>
        <ol class="pwa-install-steps">
          <li>${stepOne}</li>
          <li>Une fois l'icône installée sur votre appareil, l'application démarre instantanément hors connexion et conserve vos modifications d'éléments jusqu'au retour du réseau.</li>
        </ol>
        <div class="pwa-install-copy-row">
          <button type="button" class="btn btn-secondary btn-sm" data-pwa-action="copy-url">${copyIcon} Copier l'adresse de l'application</button>
          ${
            pwaCopyUrlFeedbackText
              ? `<span class="pwa-copy-feedback" role="status">${pwaCopyUrlFeedbackText}</span>`
              : ''
          }
        </div>
      </div>`;
    }
  }

  return `<div class="pwa-install-row">
    <div class="pwa-install-info">
      <span class="pwa-install-icon" aria-hidden="true">${installIcon}</span>
      <div class="pwa-install-text">
        <div class="pwa-install-title-line">
          <strong>Accès autonome hors-ligne &amp; Mode Avion</strong>
          ${swBadgeHtml}
        </div>
        <span>Installez l'application sur votre PC ou smartphone pour l'ouvrir sans réseau, consulter et modifier tous vos éléments en mode avion.</span>
      </div>
    </div>
    <div class="pwa-install-actions">${actionBtnHtml}</div>
  </div>${guideHtml}`;
}

function handlePwaBannerClick(ev: Event): void {
  const target = ev.target as HTMLElement | null;
  const btn = target?.closest?.('[data-pwa-action]') as HTMLElement | null;
  if (!btn) return;
  const action = btn.getAttribute('data-pwa-action');
  if (action === 'install') {
    void triggerPwaInstallPrompt();
  } else if (action === 'toggle-guide') {
    pwaInstallGuideExpanded = !pwaInstallGuideExpanded;
    syncPwaInstallUi();
  } else if (action === 'close-guide') {
    pwaInstallGuideExpanded = false;
    syncPwaInstallUi();
  } else if (action === 'copy-url') {
    void copyAppUrlForInstall();
  }
}

export function syncPwaInstallUi(): void {
  if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
  const menuBanner = document.getElementById('pwa-install-banner');
  const storageBox = document.getElementById('storage-pwa-offline-box');
  if (!menuBanner && !storageBox) return;

  const state = getPwaInstallState();
  const isLocalFileProtocol = state.protocol === 'file:';

  if (menuBanner) {
    if (!(menuBanner as unknown as { __pwaBound?: boolean }).__pwaBound) {
      menuBanner.addEventListener('click', handlePwaBannerClick);
      (menuBanner as unknown as { __pwaBound?: boolean }).__pwaBound = true;
    }
    if (isLocalFileProtocol || (state.isStandalone && state.online)) {
      menuBanner.innerHTML = '';
      menuBanner.setAttribute('hidden', '');
    } else {
      menuBanner.removeAttribute('hidden');
      menuBanner.innerHTML = buildPwaBannerMarkup(state, 'menu');
    }
  }

  if (storageBox) {
    if (!(storageBox as unknown as { __pwaBound?: boolean }).__pwaBound) {
      storageBox.addEventListener('click', handlePwaBannerClick);
      (storageBox as unknown as { __pwaBound?: boolean }).__pwaBound = true;
    }
    if (isLocalFileProtocol) {
      storageBox.innerHTML = '';
      storageBox.setAttribute('hidden', '');
    } else {
      storageBox.removeAttribute('hidden');
      storageBox.innerHTML = buildPwaBannerMarkup(state, 'storage');
    }
  }
}

function initStandaloneStatusManager(): void {
  void registerOfflineServiceWorker();

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && navigator.serviceWorker) {
    navigator.serviceWorker.addEventListener?.('message', (ev: MessageEvent) => {
      if (ev?.data?.type === 'OFFLINE_CACHE_READY') {
        offlineServiceWorkerReadyFlag = true;
        syncPwaInstallUi();
      }
    });
    navigator.serviceWorker.addEventListener?.('controllerchange', () => {
      offlineServiceWorkerReadyFlag = true;
      postWarmupUrlsToWorker(navigator.serviceWorker.controller);
      syncPwaInstallUi();
    });
  }

  window.addEventListener('beforeinstallprompt', (ev: Event) => {
    ev.preventDefault();
    deferredInstallPromptEvent = ev as BeforeInstallPromptEventLike;
    syncPwaInstallUi();
  });

  window.addEventListener('appinstalled', () => {
    pwaAppInstalledSessionFlag = true;
    deferredInstallPromptEvent = null;
    pwaInstallGuideExpanded = false;
    syncPwaInstallUi();
  });

  window.addEventListener('load', () => {
    if (canRegisterOfflineServiceWorker() && navigator.serviceWorker?.controller) {
      postWarmupUrlsToWorker(navigator.serviceWorker.controller);
    }
    syncPwaInstallUi();
  });

  window.addEventListener('online', () => {
    updateHeaderSyncBadge();
    syncPwaInstallUi();
  });
  window.addEventListener('offline', () => {
    updateHeaderSyncBadge();
    syncPwaInstallUi();
  });
  window.addEventListener('standalone-storage-status', (ev: Event) => {
    const detail = (ev as CustomEvent<StorageSyncStatus>).detail;
    updateHeaderSyncBadge(detail);
  });
  window.addEventListener('offline-db-status', () => {
    updateHeaderSyncBadge();
  });
  appActivityTracker.subscribe(() => {
    updateHeaderSyncBadge();
  });

  updateHeaderSyncBadge();
  syncPwaInstallUi();
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initStandaloneStatusManager);
  } else {
    initStandaloneStatusManager();
  }
}

const PWAManager = {
  updateHeaderSyncBadge,
  canRegisterOfflineServiceWorker,
  detectIosInstallableBrowser,
  detectStandaloneDisplayMode,
  getPwaInstallState,
  triggerPwaInstallPrompt,
  registerOfflineServiceWorker,
  syncPwaInstallUi,
};

if (typeof window !== 'undefined') {
  (window as unknown as { PWAManager: typeof PWAManager }).PWAManager = PWAManager;
}
export default PWAManager;
