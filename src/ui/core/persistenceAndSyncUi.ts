/**
 * @file src/ui/core/persistenceAndSyncUi.ts
 * @description Sauvegarde automatique rapide (`<= 300 ms`), surveillance passive au retour de focus,
 * intégration silencieuse des rechargements distants multi-appareils, canal inter-onglets `BroadcastChannel`,
 * synchronisation dossier local CSV et centralisation des voyants d'activité/renouvellement d'autorisation.
 */

import {
  DEFAULT_INITIAL_AGENDA_ID,
  DEFAULT_INITIAL_AGENDA_NAME,
  defaultIncrementalProjectionCache,
} from '../../logic.ts';
import { appPowerGovernor } from '../../storageEngine.ts';

import {
  AppState,
  STORAGE_KEY_HEADER_LAYOUT,
  STORAGE_KEY_HEADER_ROWS_VISIBILITY,
  applyAgendaRecordToAppState,
  ensureReferenceTablesForElements,
  getUiCoreCallbacks,
  isEtatsModuleEnabledLocal,
  isLongPressSuppressingClick,
  registerUiCoreCallbacks,
  showToast,
  sortElementsWithAppState,
  syncRefTablesAndElements,
} from './appStateStore.ts';

let _lastStorageWriteErrorMsg = '';
let _lastStorageWriteErrorAt = 0;

export function notifyVisibleStorageWriteError(err: any): void {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const cb = getUiCoreCallbacks();
  const st = win?.StandaloneStorage?.getStatus?.();
  if (
    err?.code === 'FSA_PERMISSION_PROMPT_REQUIRED' ||
    err?.code === 'FSA_NO_DIRECTORY_SELECTED' ||
    err?.code === 'FSA_PERMISSION_DENIED' ||
    st?.authRenewalRequired ||
    win?.StandaloneStorage?.isDegradedLocalSession?.()
  ) {
    cb.updateStorageSecurityUI?.();
    return;
  }
  const msg = String(err?.message || err || '').trim();
  if (!msg) return;
  const now = Date.now();
  if (msg === _lastStorageWriteErrorMsg && now - _lastStorageWriteErrorAt < 8000) {
    return;
  }
  _lastStorageWriteErrorMsg = msg;
  _lastStorageWriteErrorAt = now;
  cb.updateStorageSecurityUI?.();
  showToast('Synchronisation / écriture impossible : ' + msg, 'danger');
}

export function saveStateToStorage(
  options: { markDirty?: boolean; immediate?: boolean; agendaId?: string; skipCloudSchedule?: boolean } = {}
): Promise<void> {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  try {
    const shouldMarkDirty = options.markDirty !== false && !AppState._isApplyingRemote;
    const isImmediate = Boolean(options.immediate);
    const targetAgendaId = options.agendaId || AppState.activeAgendaId || DEFAULT_INITIAL_AGENDA_ID;
    const snapshotState = {
      parametres: AppState.parametres ? { ...AppState.parametres } : {},
      personnes: Array.isArray(AppState.personnes) ? [...AppState.personnes] : [],
      elements: Array.isArray(AppState.elements) ? [...AppState.elements] : [],
      refTables: AppState.refTables,
    };
    let savePromise: Promise<void> = Promise.resolve();
    if (win?.OfflineDB) {
      if (shouldMarkDirty) {
        win.OfflineDB.markDirty();
      }
      savePromise = win.OfflineDB.saveActiveAgenda(targetAgendaId, snapshotState, {
        markDirty: shouldMarkDirty,
        immediate: isImmediate,
        debounce: !isImmediate,
        skipCloudSchedule: Boolean(options.skipCloudSchedule),
      }).catch((err: any) => {
        console.error('Erreur sauvegarde asynchrone OfflineDB', err);
        win.OfflineDB?.reportSaveError?.(err?.message || String(err));
        win.PWAManager?.updateHeaderSyncBadge?.();
        notifyVisibleStorageWriteError(err);
      });
    }
    win?.PWAManager?.updateHeaderSyncBadge?.();
    return savePromise;
  } catch (e: any) {
    console.error('Erreur sauvegarde OfflineDB', e);
    win?.OfflineDB?.reportSaveError?.(e?.message || String(e));
    win?.PWAManager?.updateHeaderSyncBadge?.();
    notifyVisibleStorageWriteError(e);
    return Promise.resolve();
  }
}

/* ==========================================================================
   CANAL INTER-ONGLETS & SURVEILLANCE PASSIVE MULTI-APPAREILS AU FOCUS
   ========================================================================== */
let isSilentRemoteSyncInFlight = false;

const localTabSyncChannel =
  typeof window !== 'undefined' && typeof BroadcastChannel === 'function'
    ? new BroadcastChannel('mes_agendas_autonomes_v1711_sync')
    : null;

if (localTabSyncChannel) {
  localTabSyncChannel.onmessage = (ev) => {
    const win = typeof window !== 'undefined' ? (window as any) : undefined;
    const senderId = ev?.data?.instanceId;
    const ownId = win?.StandaloneStorage?.getInstanceId?.();
    if (senderId && ownId && senderId === ownId) return;
    appPowerGovernor.notifyExternalChangeDetected();
    void triggerPassiveFocusExternalSyncCheck();
  };
}

if (typeof window !== 'undefined') {
  (window as any).__notifyLocalTabSync = () => {
    try {
      localTabSyncChannel?.postMessage({
        ts: Date.now(),
        instanceId: (window as any).StandaloneStorage?.getInstanceId?.() || '',
      });
    } catch {
      // Ignore
    }
  };
}

export async function triggerSilentRemoteSyncCheck(): Promise<boolean> {
  if (isSilentRemoteSyncInFlight) return false;
  isSilentRemoteSyncInFlight = true;
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  try {
    if (appPowerGovernor.isSleeping()) return false;
    if (typeof document !== 'undefined' && document.hidden) return false;
    if (win?.StandaloneStorage?.isDegradedLocalSession?.()) return false;
    if (win?.OfflineDB?.hasPendingSaves?.()) return false;
    if (win?.StandaloneStorage?.isWithinLocalWriteCooldown?.(1500)) return false;
    if (typeof document !== 'undefined') {
      const elemModal = document.getElementById('modal-element');
      if (elemModal && elemModal.classList.contains('is-open')) return false;
    }
    let stSnap = win?.StandaloneStorage?.getStatus?.();
    const stMode = stSnap?.mode;
    if (!stMode || stMode === 'browser') return false;
    if (stMode === 'cloud' && typeof win?.StandaloneStorage?.tryProactiveCloudTokenRenewal === 'function') {
      await win.StandaloneStorage.tryProactiveCloudTokenRenewal().catch(() => false);
      stSnap = win?.StandaloneStorage?.getStatus?.();
    }
    if (stSnap?.authRenewalRequired) return false;
    if (typeof win?.StandaloneStorage?.checkRemoteUpdates !== 'function') return false;
    const res = await win.StandaloneStorage.checkRemoteUpdates();
    return Boolean(res?.updated);
  } catch (err) {
    console.warn('[Sync] Vérification silencieuse distante ignorée :', err);
    return false;
  } finally {
    isSilentRemoteSyncInFlight = false;
  }
}

export function reloadActiveAgendaFromOfflineDB(): void {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (!win?.OfflineDB) return;
  const cb = getUiCoreCallbacks();
  const activeId = win.OfflineDB.getActiveAgendaId();
  const activeRec = win.OfflineDB.getAgenda(activeId);
  if (activeRec) {
    AppState._isApplyingRemote = true;
    try {
      applyAgendaRecordToAppState(activeRec);
    } finally {
      AppState._isApplyingRemote = false;
    }
  }
  if (AppState.parametres?.max_server_backups) {
    win.StandaloneStorage?.setMaxServerBackups?.(AppState.parametres.max_server_backups);
  }
  cb.updateHeaderUI?.();
  cb.renderAgendasList?.();
  cb.renderPersonnesTable?.();
  cb.renderActiveView?.();
  cb.updateStorageSecurityUI?.();
}

export async function triggerPassiveFocusExternalSyncCheck(): Promise<void> {
  if (isSilentRemoteSyncInFlight) return;
  isSilentRemoteSyncInFlight = true;
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const cb = getUiCoreCallbacks();
  try {
    if (typeof document !== 'undefined' && document.hidden) return;
    if (win?.StandaloneStorage?.isDegradedLocalSession?.()) return;
    if (win?.OfflineDB?.hasPendingSaves?.()) return;
    if (win?.StandaloneStorage?.isWithinLocalWriteCooldown?.(1500)) return;
    if (typeof document !== 'undefined') {
      const elemModal = document.getElementById('modal-element');
      if (elemModal && elemModal.classList.contains('is-open')) return;
    }
    const stSnap = win?.StandaloneStorage?.getStatus?.();
    const stMode = stSnap?.mode;
    if (!stMode || stMode === 'browser' || stSnap?.authRenewalRequired) return;
    if (typeof win?.StandaloneStorage?.checkExternalUpdatesOnFocus === 'function') {
      const res = await win.StandaloneStorage.checkExternalUpdatesOnFocus();
      if (res?.updated) {
        reloadActiveAgendaFromOfflineDB();
        cb.updateStorageSecurityUI?.();
      }
    } else if (typeof win?.StandaloneStorage?.checkRemoteUpdates === 'function') {
      await win.StandaloneStorage.checkRemoteUpdates();
    }
  } catch (err) {
    console.warn('[Sync] Vérification passive au focus ignorée :', err);
  } finally {
    isSilentRemoteSyncInFlight = false;
  }
}

export function setupAutosaveTimer(): void {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (AppState.autosaveIntervalId) {
    clearInterval(AppState.autosaveIntervalId);
    AppState.autosaveIntervalId = null;
  }
  if (AppState.remotePullIntervalId) {
    clearInterval(AppState.remotePullIntervalId);
    AppState.remotePullIntervalId = null;
  }
  const delayMin = Math.max(1, Number(AppState.parametres.sauvegarde_auto_delai_minutes) || 5);
  const delayMs = delayMin * 60 * 1000;
  const activeMode = win?.StandaloneStorage?.getStatus?.()?.mode || 'fsa';

  // Proposition 11, 12 & 14 : Veille adaptative (15s -> 30s -> 60s -> 120s -> 300s -> arrêt en inactivité),
  // 0 % d'activité en arrière-plan (`document.hidden`), et espacement x3 sur batterie faible (`<= 20 %`)
  appPowerGovernor.configureTimers({
    baseAutosaveDelayMs: delayMs,
    storageMode: activeMode,
    onAdaptiveSyncCheck: () => triggerSilentRemoteSyncCheck(),
    onSecondaryAutosaveTick: () => {
      if (win?.StandaloneStorage?.isDegradedLocalSession?.()) return;
      if (win?.OfflineDB?.hasPendingSaves?.()) {
        void win.OfflineDB.flushPendingSaves?.();
      } else {
        void triggerSilentRemoteSyncCheck();
      }
    },
    onWakeCheck: () => {
      void triggerPassiveFocusExternalSyncCheck();
    },
  });
}

export async function waitForBridgeModules(): Promise<void> {
  if (typeof window === 'undefined') return;
  const win = window as any;
  for (let i = 0; i < 80; i++) {
    if (
      win.OfflineDB &&
      win.StandaloneStorage &&
      win.ZipLocalSync &&
      win.ExcelSync &&
      win.GoogleSheetsSync &&
      win.AppActivityTracker &&
      win.AppRevisionMonitor
    ) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

/* Centralisation exclusive des animations d'activité (lecture, écriture, synchronisation) sur #header-sync-badge */
export function setupActivityIndicatorsUI(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const win = window as any;
  if (win.__activityIndicatorsBound || !win.AppActivityTracker) return;
  win.__activityIndicatorsBound = true;

  const hourglassEl = document.getElementById('app-busy-hourglass');
  const ioEl = document.getElementById('app-io-indicator');
  if (hourglassEl) {
    hourglassEl.classList.remove('is-visible');
    hourglassEl.setAttribute('aria-hidden', 'true');
  }
  if (ioEl) {
    ioEl.classList.remove('is-visible');
    ioEl.setAttribute('aria-hidden', 'true');
  }

  win.AppActivityTracker.subscribe((snap: any) => {
    if (win.PWAManager?.updateHeaderSyncBadge) {
      win.PWAManager.updateHeaderSyncBadge();
      return;
    }
    const syncBadgeEl = document.getElementById('header-sync-badge');
    if (!syncBadgeEl) return;
    const isIoOnly = Boolean(
      snap?.ioActive || win.__isManualSyncInFlight || syncBadgeEl.dataset?.manualSyncLock === '1'
    );
    if (isIoOnly) {
      syncBadgeEl.classList.remove('sync-unsynced', 'sync-error', 'sync-local');
      if (!syncBadgeEl.classList.contains('is-io-active')) {
        syncBadgeEl.classList.add('is-io-active');
      }
      syncBadgeEl.setAttribute('data-sync-level', 'busy');
      syncBadgeEl.setAttribute('aria-busy', 'true');
      syncBadgeEl.title = 'Lecture/Écriture en cours...';
      syncBadgeEl.setAttribute('aria-label', 'Lecture/Écriture en cours...');
    } else {
      syncBadgeEl.classList.remove('is-io-active', 'is-hourglass-busy', 'sync-busy');
      syncBadgeEl.setAttribute('aria-busy', 'false');
      if (syncBadgeEl.getAttribute('aria-label') === 'Lecture/Écriture en cours...') {
        syncBadgeEl.title = 'Données synchronisées';
        syncBadgeEl.setAttribute('aria-label', 'Données synchronisées');
      }
    }
  });
}

/* ==========================================================================
   SYNCHRONISATION DOSSIER LOCAL CSV & SAUVEGARDE DIRECTE EN UN SEUL CLIC
   ========================================================================== */
export function openLocalSyncModal(): void {
  if (typeof document === 'undefined') return;
  const win = window as any;
  const cb = getUiCoreCallbacks();
  const fsaPanel = document.getElementById('local-sync-fsa-panel');
  const fallbackPanel = document.getElementById('local-sync-fallback-panel');
  const dirNameEl = document.getElementById('local-sync-dir-name');
  const prefixEl = document.getElementById('local-sync-prefix-example');

  const agendaNom = AppState.parametres?.liste_nom || DEFAULT_INITIAL_AGENDA_NAME;
  const cleanPrefix = win.ZipLocalSync?.sanitizeAgendaId?.(agendaNom) || DEFAULT_INITIAL_AGENDA_ID;
  if (prefixEl) prefixEl.textContent = `${cleanPrefix}_elements.csv`;

  const supported = win.ZipLocalSync?.isFileSystemAccessSupported?.() || false;
  if (fsaPanel) fsaPanel.style.display = supported ? 'block' : 'none';
  if (fallbackPanel) fallbackPanel.style.display = supported ? 'none' : 'block';

  if (dirNameEl) {
    dirNameEl.textContent = win.ZipLocalSync?.getLinkedDirectoryName?.() || 'Aucun dossier lié';
  }
  cb.openModal?.('modal-local-sync');
}

export async function handleLocalPush(): Promise<void> {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (!win?.ZipLocalSync) return;
  void win.StandaloneStorage?.prepareFsaUserGestureIfActive?.({ forceManual: true });
  try {
    const res = await win.ZipLocalSync.pushToLocalDirectory({
      agendaName: AppState.parametres?.liste_nom || DEFAULT_INITIAL_AGENDA_NAME,
      parametres: AppState.parametres,
      elements: AppState.elements,
      personnes: AppState.personnes,
      refTables: AppState.refTables,
    });
    const dirNameEl = typeof document !== 'undefined' ? document.getElementById('local-sync-dir-name') : null;
    if (dirNameEl) dirNameEl.textContent = res.directoryName;
    win.OfflineDB?.markExportedOrSynced?.();
    showToast(`Synchronisé dans "${res.directoryName}" (${res.filesWritten.join(', ')})`, 'success');
  } catch (err: any) {
    if (err && err.name === 'AbortError') return;
    showToast('Erreur dossier local : ' + (err?.message || String(err)), 'danger');
  }
}

export async function handleLocalPull(): Promise<void> {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (!win?.ZipLocalSync) return;
  void win.StandaloneStorage?.prepareFsaUserGestureIfActive?.({ forceManual: true });
  const cb = getUiCoreCallbacks();
  try {
    const agendaNom = AppState.parametres?.liste_nom || DEFAULT_INITIAL_AGENDA_NAME;
    const res = await win.ZipLocalSync.inspectLocalDirectoryAgenda(agendaNom);
    const dirNameEl = typeof document !== 'undefined' ? document.getElementById('local-sync-dir-name') : null;
    if (dirNameEl) dirNameEl.textContent = res.directoryName;

    if (res.filesFound.length === 0) {
      showToast(`Aucun fichier CSV compatible trouvé pour "${agendaNom}" dans "${res.directoryName}".`, 'warning');
      return;
    }

    cb.openConfirmDeleteModal?.(
      `Remplacer les données locales actuelles de l'agenda "${agendaNom}" par les ${res.elementsRows.length} élément(s) trouvé(s) dans "${res.directoryName}" (${res.filesFound.join(', ')}) ?`,
      async () => {
        const prevElementIds = new Set(
          (AppState.elements || [])
            .filter((t) => t && !t.isVirtualRecurrence && Number(t.id_element) > 0)
            .map((t) => Number(t.id_element))
        );
        const incomingElements =
          res.elementsRows.length > 0
            ? win.ZipLocalSync.normalizeIncomingElements(res.elementsRows)
            : AppState.elements;
        const nextParametres =
          res.parametresRows.length > 0
            ? win.ZipLocalSync.normalizeIncomingParametres(
                res.parametresRows[0],
                agendaNom,
                AppState.parametres
              )
            : AppState.parametres;
        const ensured = ensureReferenceTablesForElements(
          res.refTables || AppState.refTables,
          incomingElements,
          nextParametres ? { parametres: nextParametres } : undefined
        );
        const nextElementIds = new Set(
          (ensured.elements || [])
            .filter((t: any) => t && !t.isVirtualRecurrence && Number(t.id_element) > 0)
            .map((t: any) => Number(t.id_element))
        );
        const removedElementIds = Array.from(prevElementIds).filter((id) => !nextElementIds.has(id));
        if (removedElementIds.length > 0 && win.OfflineDB?.recordDeletedElementIds) {
          win.OfflineDB.recordDeletedElementIds(AppState.activeAgendaId, removedElementIds);
        }
        AppState.parametres = nextParametres;
        AppState.refTables = ensured.refTables;
        AppState.elements = ensured.elements;
        if (res.personnesRows.length > 0) {
          AppState.personnes = win.ZipLocalSync.normalizeIncomingPersonnes(res.personnesRows);
        }
        syncRefTablesAndElements();
        defaultIncrementalProjectionCache.clear();
        AppState.elements = sortElementsWithAppState(AppState.elements);
        if (res.parametresRows.length > 0) {
          if (AppState.parametres?.header_layout && cb.normalizeHeaderLayoutLocal) {
            const normHdr = cb.normalizeHeaderLayoutLocal(AppState.parametres.header_layout);
            cb.setCurrentHeaderLayout?.(normHdr);
            try {
              localStorage.setItem(STORAGE_KEY_HEADER_LAYOUT, JSON.stringify(normHdr));
            } catch {
              // Ignore
            }
            cb.applyHeaderLayoutToDOM?.(normHdr);
          }
          if (AppState.parametres?.header_rows_visibility && cb.normalizeHeaderRowsVisibilityLocal) {
            const normVis = cb.normalizeHeaderRowsVisibilityLocal(AppState.parametres.header_rows_visibility);
            cb.setCurrentHeaderRowsVisibility?.(normVis);
            try {
              localStorage.setItem(STORAGE_KEY_HEADER_ROWS_VISIBILITY, JSON.stringify(normVis));
            } catch {
              // Ignore
            }
            cb.applyHeaderRowsVisibilityToDOM?.(normVis);
          }
        }
        if (!isEtatsModuleEnabledLocal()) {
          cb.unmountEtatsManagerModal?.();
        }
        cb.syncModuleVisibilityInDom?.();
        cb.refreshDynamicRefControls?.();
        cb.refreshMultiCriteriaFilterUI?.();
        if (win.OfflineDB) {
          await win.OfflineDB.saveActiveAgenda(AppState.activeAgendaId, AppState, { markDirty: false });
          win.OfflineDB.markExportedOrSynced();
        }
        cb.updateHeaderUI?.();
        cb.renderPersonnesTable?.();
        cb.renderAgendasList?.();
        cb.renderActiveView?.();
        cb.closeModal?.('modal-local-sync');
        showToast(`Agenda "${agendaNom}" rechargé depuis "${res.directoryName}".`, 'success');
      }
    );
  } catch (err: any) {
    if (err && err.name === 'AbortError') return;
    showToast('Erreur lecture dossier local : ' + (err?.message || String(err)), 'danger');
  }
}

let isExecutingDirectSave = false;
const MIN_DIRECT_SAVE_SPIN_MS = 450;

export async function executeDirectAgendaSave(ev?: Event): Promise<void> {
  const targetEl =
    typeof Element !== 'undefined'
      ? ev?.currentTarget instanceof Element
        ? ev.currentTarget
        : ev?.target instanceof Element
          ? ev.target
          : null
      : null;
  if (targetEl && isLongPressSuppressingClick(targetEl)) {
    ev?.preventDefault?.();
    return;
  }
  if (isExecutingDirectSave) return;
  isExecutingDirectSave = true;

  const saveBtnEl =
    typeof document !== 'undefined' && typeof document.getElementById === 'function'
      ? document.getElementById('btn-exit-save')
      : null;
  const saveStartedAt = Date.now();
  if (saveBtnEl) {
    saveBtnEl.classList.add('is-saving-spin');
    saveBtnEl.setAttribute('aria-busy', 'true');
  }

  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const cb = getUiCoreCallbacks();
  const activeId = AppState.activeAgendaId || DEFAULT_INITIAL_AGENDA_ID;
  const agendaNom = (AppState.parametres?.liste_nom || DEFAULT_INITIAL_AGENDA_NAME).trim() || DEFAULT_INITIAL_AGENDA_NAME;

  try {
    let st = win?.StandaloneStorage?.getStatus?.();
    if (
      st?.mode === 'fsa' &&
      !win?.StandaloneStorage?.isDegradedLocalSession?.() &&
      Boolean(
        !win?.StandaloneStorage?.isFsaDirectoryAuthorized?.() ||
          win?.StandaloneStorage?.getLinkedFsaDirectoryName?.() ||
          st?.usingOfflineFallback
      )
    ) {
      try {
        await win.StandaloneStorage.resumeFsaSessionOnUserGesture?.();
      } catch {
        // Repli silencieux sur l'état courant
      }
    }

    syncRefTablesAndElements();
    await saveStateToStorage({ markDirty: false, immediate: true, agendaId: activeId });
    await win?.OfflineDB?.flushPendingSaves?.();

    st = win?.StandaloneStorage?.getStatus?.();
    const vault = win?.StandaloneStorage?.getVaultSummary?.();

    const isFsaConnected =
      st?.mode === 'fsa' && Boolean(win?.StandaloneStorage?.isFsaDirectoryAuthorized?.());
    const isRemoteConnected =
      Boolean(st) && ['php', 'webdav', 'cloud'].includes(st.mode) && !vault?.locked;
    const isEngineExternalConnected = isFsaConnected || isRemoteConnected;

    const csvDirName = win?.ZipLocalSync?.isFileSystemAccessSupported?.()
      ? String(win.ZipLocalSync.getLinkedDirectoryName?.() || '').trim()
      : '';
    const hasCsvDirConnected = Boolean(csvDirName);

    if (isEngineExternalConnected || hasCsvDirConnected) {
      let syncedTargetLabel = '';
      if (isEngineExternalConnected && typeof win?.StandaloneStorage?.syncNow === 'function') {
        await win.StandaloneStorage.syncNow();
        reloadActiveAgendaFromOfflineDB();
        syncedTargetLabel = isFsaConnected
          ? String(win?.StandaloneStorage?.getLinkedFsaDirectoryName?.() || '').trim()
          : st.mode === 'cloud' && st.targetFolderName
            ? `Google Drive (${st.targetFolderName})`
            : String(win?.StandaloneStorage?.STORAGE_MODE_LABELS?.[st.mode] || st.mode).trim();
      }
      if (hasCsvDirConnected) {
        const csvRes = await win.ZipLocalSync.pushToLocalDirectory({
          agendaName: agendaNom,
          parametres: AppState.parametres,
          elements: AppState.elements,
          personnes: AppState.personnes,
          refTables: AppState.refTables,
        });
        if (!syncedTargetLabel) {
          syncedTargetLabel = String(csvRes?.directoryName || csvDirName).trim();
        }
      }
      win?.OfflineDB?.markExportedOrSynced?.(AppState.activeAgendaId || activeId);
      cb.updateStorageSecurityUI?.();
      win?.PWAManager?.updateHeaderSyncBadge?.();
      const currentNom = AppState.parametres?.liste_nom || agendaNom;
      showToast(
        syncedTargetLabel
          ? `Agenda « ${currentNom} » sauvegardé dans « ${syncedTargetLabel} ».`
          : `Agenda « ${currentNom} » sauvegardé et synchronisé.`,
        'success'
      );
      return;
    }

    const zipName = cb.buildAutonomousBackupFilename
      ? cb.buildAutonomousBackupFilename(agendaNom)
      : undefined;
    if (cb.executeExportZipFromModal) {
      await cb.executeExportZipFromModal(zipName);
    } else {
      win?.OfflineDB?.markExportedOrSynced?.(activeId);
      win?.PWAManager?.updateHeaderSyncBadge?.();
      showToast(`Agenda « ${agendaNom} » sauvegardé hors-ligne.`, 'success');
    }
  } catch (err: any) {
    if (err && err.name === 'AbortError') return;
    showToast("Erreur lors de la sauvegarde de l'agenda : " + (err?.message || String(err)), 'danger');
  } finally {
    if (saveBtnEl) {
      const elapsed = Date.now() - saveStartedAt;
      if (elapsed < MIN_DIRECT_SAVE_SPIN_MS) {
        await new Promise((resolve) => setTimeout(resolve, MIN_DIRECT_SAVE_SPIN_MS - elapsed));
      }
      saveBtnEl.classList.remove('is-saving-spin');
      saveBtnEl.setAttribute('aria-busy', 'false');
    }
    isExecutingDirectSave = false;
  }
}

registerUiCoreCallbacks({
  saveStateToStorage,
  triggerSilentRemoteSyncCheck,
});
