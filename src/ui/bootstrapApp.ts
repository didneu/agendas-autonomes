/**
 * @file src/ui/bootstrapApp.ts
 * @description Orchestrateur de démarrage applicatif (initApp / bootAgendaApp), liaison des écouteurs globaux
 * multi-appareils, enregistrement complet des callbacks inter-couches et lancement idempotent au chargement du DOM.
 */

import {
  APP_VERSION,
  DEFAULT_INITIAL_AGENDA_ID,
  resolveHideCompletedFromShowCheckbox,
  resolveHideRecurrencesFromShowCheckbox,
  shouldAutoStartVoiceDictation,
} from '../logic.ts';
import { appPowerGovernor, relayOneDriveOAuthPopupCallbackIfPresent, relaySilentOAuthIframeCallbackIfPresent } from '../storageEngine.ts';

declare global {
  interface Window {
    OfflineDB?: any;
    StandaloneStorage?: any;
  }
}

import {
  AppState,
  INITIAL_DICTEE_REQUESTED,
  INITIAL_ELEMENTS,
  INITIAL_PARAMETRES,
  INITIAL_PERSONNES,
  STORAGE_KEY_HIDE_OCCURRENCES,
  STORAGE_KEY_SHOW_OCCURRENCES,
  applyAgendaRecordToAppState,
  createDefaultRefTablesLocal,
  getUiCoreCallbacks,
  loadSavedDndNesting,
  registerUiCoreCallbacks,
  resetAllListAndDailyExpandedCards,
  showToast,
  syncRefTablesAndElements,
} from './core/appStateStore.ts';
import { ensureClaySharedDefsMounted } from './core/clay3dIcons.ts';

import {
  reloadActiveAgendaFromOfflineDB,
  setupActivityIndicatorsUI,
  setupAutosaveTimer,
  triggerPassiveFocusExternalSyncCheck,
  waitForBridgeModules,
} from './core/persistenceAndSyncUi.ts';

import {
  bindFormDraftAutosaveEvents,
  flushActiveFormDraftsNow,
  restorePendingFormDraftsAfterBoot,
} from './core/formDraftPersistenceUi.ts';

import {
  applyDisplaySizesToDOM,
  applyElementColorCriterionToDOM,
  applyElementFrameHeightToDOM,
  applyTheme,
  applyViewTypographyToDOM,
  setupRevisionNoticeUI,
} from './core/themeAndTypographyUi.ts';

import {
  bindExcelImportModalEvents,
  bindGoogleSheetsModalEvents,
} from './core/printAndSpreadsheetUi.ts';

import {
  applySavedCalendarZoomsToDOM,
  setupMonthlyZoomInteractions,
  setupTouchTooltips,
  setupTouchTwoFingerTextUnlock,
  setupVirtualKeyboardScrollManagement,
  setupWeeklyZoomInteractions,
  syncVisualViewportSafeArea,
} from './views/calendarZoomAndTouchTooltips.ts';

import {
  initMultiCriteriaDropdowns,
  initReorderableMenus,
  setupHeaderStickyResizeObserver,
  setupViewportResizeSync,
  syncDndNestingButtonsUI,
  syncStickyHeaderOffsets,
  toggleDndNestingModeUI,
  updateHeaderUI,
} from './views/headerController.ts';

import {
  applyUnifiedFilters,
  bindHeaderToggleExpandAllButton,
  bindSelectAllCheckboxEvents,
  buildNestedElementTreeLocal,
  renderActiveView,
  sortElements,
  toggleGlobalSuccinctSubElementsUI,
} from './views/listAndDailyViews.ts';

import { bindCalendarNavigationButtons } from './views/calendarViews.ts';

import {
  bindModalManagerEvents,
  closeModal,
  openConfirmDeleteModal,
  openModal,
} from './modals/modalManager.ts';

import {
  bindAgendasManagerModalEvents,
  openAgendaTransferModal,
  renderAgendasList,
} from './modals/agendasManagerModal.ts';

import {
  bindStartupStorageErrorModalEvents,
  bindStorageVaultAndConflictEvents,
  enforceLockedUntestedOptionsUI,
  getSelectedVaultPersistenceOptions,
  isStartupDirectoryDegradedDismissed,
  openStartupStorageErrorModal,
  selectStorageModeTabUI,
  setStartupDirectoryDegradedDismissed,
  updateStorageSecurityUI,
} from './modals/storageVaultAndConflictModals.ts';

import {
  bindElementMediaVoiceAndBulkEvents,
  openElementModal,
  openMediaViewerModal,
  refreshDynamicRefControls,
  setupParentTreePicker,
  toggleElementComplete,
  triggerQuickVoiceElement,
  unlockAudioPlaybackContext,
  updateFilterModalCounts,
} from './modals/elementEditorAndMediaModal.ts';

import {
  bindSettingsDirectoryAndSortEvents,
  renderPersonnesTable,
} from './modals/settingsAndRefTablesModal.ts';

import {
  bindMainMenuSearchFilterAndPrintEvents,
  enhanceSingleButtonIconDOM,
  initMainMenuHybridUI,
  renderRegexPreview,
  setupButtonIconsMaximizer,
  setupButtonTouchZoomEffect,
  updateFilterLiveSummaryUI,
} from './modals/mainMenuAndPrintModals.ts';

import {
  bindDisplaySizesModalEvents,
  openDisplaySizesModal,
  syncDisplaySizesModalUI,
} from './modals/displaySizesModal.ts';
import {
  bindModulesSelectionModalEvents,
  openModulesSelectionModal,
} from './modals/modulesSelectionModal.ts';
import {
  bindEtatsManagerModalEvents,
  openEtatsManagerModal,
  unmountEtatsManagerModal,
} from './modals/etatsManagerModal.ts';

export function registerAllModalCallbacks(): void {
  registerUiCoreCallbacks({
    updateFilterModalCounts,
    refreshDynamicRefControls,
    renderPersonnesTable,
    renderAgendasList,
    updateStorageSecurityUI,
    getSelectedVaultPersistenceOptions,
    openModal,
    closeModal,
    openElementModal,
    toggleElementComplete,
    openAgendaTransferModal,
    openMediaViewerModal,
    updateFilterLiveSummaryUI,
    renderRegexPreview,
    enhanceSingleButtonIconDOM,
    openConfirmDeleteModal,
    renderActiveView,
    updateHeaderUI,
    sortElements,
    applyUnifiedFilters,
    buildNestedElementTreeLocal,
    syncDisplaySizesModalUI,
    openDisplaySizesModal,
    openModulesSelectionModal,
    openEtatsManagerModal,
    unmountEtatsManagerModal,
    applySavedCalendarZoomsToDOM,
  });
}

export async function initApp(): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const win = window as any;
  AppState.allowDndNesting = loadSavedDndNesting();

  ensureClaySharedDefsMounted();
  registerAllModalCallbacks();
  syncDndNestingButtonsUI();

  await waitForBridgeModules();
  enforceLockedUntestedOptionsUI();
  selectStorageModeTabUI('fsa');
  await win.StandaloneStorage?.ensureFsaDefaultMode?.();
  void appPowerGovernor.initBatteryMonitor();
  setupActivityIndicatorsUI();
  setupButtonTouchZoomEffect();
  setupButtonIconsMaximizer();

  if (!win.__standaloneListenersBound) {
    win.__standaloneListenersBound = true;
    const tryResumeFsaOnUserGesture = () => {
      if (!win.StandaloneStorage?.resumeFsaSessionOnUserGesture) return;
      if (isStartupDirectoryDegradedDismissed()) return;
      const errModal = document.getElementById('modal-startup-storage-error');
      if (errModal?.classList.contains('is-open')) return;
      const st = win.StandaloneStorage.getStatus?.();
      if (st && st.mode === 'fsa' && st.usingOfflineFallback) {
        void win.StandaloneStorage.resumeFsaSessionOnUserGesture().then((resumed: boolean) => {
          if (resumed) {
            setStartupDirectoryDegradedDismissed(false);
            reloadActiveAgendaFromOfflineDB();
            updateStorageSecurityUI();
          }
        });
      }
    };
    const onPassiveUserGesture = () => {
      appPowerGovernor.notifyUserActivity();
      tryResumeFsaOnUserGesture();
    };
    window.addEventListener('click', onPassiveUserGesture, { capture: true, passive: true });
    window.addEventListener('pointerdown', onPassiveUserGesture, { capture: true, passive: true });
    window.addEventListener('keydown', onPassiveUserGesture, { capture: true, passive: true });
    window.addEventListener('standalone-storage-status', (ev: any) => {
      if (ev?.detail?.mode) {
        appPowerGovernor.setActiveStorageMode(ev.detail.mode);
      }
      if (ev?.detail && ev.detail.usingOfflineFallback === false) {
        setStartupDirectoryDegradedDismissed(false);
      }
      updateStorageSecurityUI(ev?.detail);
    });
    window.addEventListener('standalone-vault-locked', () => {
      updateStorageSecurityUI();
    });
    window.addEventListener('standalone-remote-reload', () => {
      reloadActiveAgendaFromOfflineDB();
    });
    window.addEventListener('standalone-agenda-updated', (ev: any) => {
      const updatedId = ev?.detail?.agendaId || ev?.detail?.agenda?.agendaId;
      if (!updatedId || updatedId === AppState.activeAgendaId) {
        reloadActiveAgendaFromOfflineDB();
      } else {
        renderAgendasList();
      }
    });
    window.addEventListener('focus', () => {
      appPowerGovernor.notifyUserActivity(true);
      void triggerPassiveFocusExternalSyncCheck();
    });
    window.addEventListener('pageshow', () => {
      appPowerGovernor.wakeUp({ triggerImmediateCheck: true });
    });
    document.addEventListener('freeze', () => {
      flushActiveFormDraftsNow();
      void win.OfflineDB?.flushPendingSaves?.();
      appPowerGovernor.enterSleep();
    });
    document.addEventListener('resume', () => {
      appPowerGovernor.wakeUp({ triggerImmediateCheck: true });
    });
    window.addEventListener('online', () => {
      appPowerGovernor.notifyUserActivity(true);
      if (isStartupDirectoryDegradedDismissed()) return;
      void (async () => {
        try {
          if (win.StandaloneStorage?.syncNow) {
            await win.StandaloneStorage.syncNow();
          } else {
            await triggerPassiveFocusExternalSyncCheck();
          }
        } catch {
          // La file hors-ligne reste protégée localement
        } finally {
          win.PWAManager?.updateHeaderSyncBadge?.();
          updateStorageSecurityUI();
        }
      })();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        flushActiveFormDraftsNow();
        void win.OfflineDB?.flushPendingSaves?.();
        appPowerGovernor.enterSleep();
      } else {
        appPowerGovernor.wakeUp({ triggerImmediateCheck: true });
      }
    });
  }

  let loadedLocalBoot = false;
  if (window.OfflineDB) {
    try {
      const boot = await window.OfflineDB.initAndLoad({
        agendaId: DEFAULT_INITIAL_AGENDA_ID,
        parametres: INITIAL_PARAMETRES,
        personnes: INITIAL_PERSONNES,
        elements: INITIAL_ELEMENTS,
        refTables: createDefaultRefTablesLocal(),
      });
      applyAgendaRecordToAppState(boot.activeAgenda);
      loadedLocalBoot = true;
    } catch (err) {
      console.warn('[App] Repli sur les données locales par défaut :', err);
    }
  }
  if (!loadedLocalBoot) {
    AppState.activeAgendaId = DEFAULT_INITIAL_AGENDA_ID;
    AppState.parametres = { ...INITIAL_PARAMETRES };
    AppState.personnes = [...INITIAL_PERSONNES];
    AppState.refTables = createDefaultRefTablesLocal();
    AppState.elements = [...INITIAL_ELEMENTS];
    syncRefTablesAndElements();
    AppState.elements = sortElements(AppState.elements);
    getUiCoreCallbacks().syncModuleVisibilityInDom?.();
    refreshDynamicRefControls();
    applyTheme(AppState.parametres?.theme || 'sombre', false);
    applyElementColorCriterionToDOM(AppState.parametres?.element_color_criterion);
    applyElementFrameHeightToDOM(AppState.parametres?.element_frame_height);
    applyViewTypographyToDOM(AppState.parametres?.view_font_family, AppState.parametres?.view_font_size);
    applyDisplaySizesToDOM(
      AppState.parametres?.menu_button_scale,
      AppState.parametres?.checkbox_size,
      AppState.parametres?.collapse_button_size,
      AppState.parametres?.element_badge_button_scale
    );
    applySavedCalendarZoomsToDOM();
    updateHeaderUI();
  }

  // Section 1 : Vérification immédiate des droits d'accès au répertoire local/virtuel et synchronisation initiale au démarrage
  let pendingStartupStorageFailure: {
    reasonCode?: string;
    diagnosticTitle?: string;
    leadMessage?: string;
    diagnosticMessage?: string;
  } | null = null;
  const skipInteractiveStartupCheck = (() => {
    try {
      return new URLSearchParams(window.location.search).get('autostart') === '1';
    } catch {
      return false;
    }
  })();

  if (skipInteractiveStartupCheck) {
    setStartupDirectoryDegradedDismissed(true);
    if (window.StandaloneStorage?.autoConnectAndSync) {
      try {
        const autoRes = await window.StandaloneStorage.autoConnectAndSync();
        if (autoRes?.updatedFromRemote || autoRes?.synced) {
          reloadActiveAgendaFromOfflineDB();
        }
        updateStorageSecurityUI();
      } catch (autoErr) {
        console.warn('[App][autoConnectAndSync]', autoErr);
      }
    }
  } else if (window.StandaloneStorage?.verifyStartupDirectoryAndInitialSync) {
    try {
      const startupRes = await window.StandaloneStorage.verifyStartupDirectoryAndInitialSync();
      if (startupRes?.ok) {
        if (startupRes.synced || startupRes.connected) {
          reloadActiveAgendaFromOfflineDB();
        }
        updateStorageSecurityUI();
      } else if (startupRes && !startupRes.locked) {
        pendingStartupStorageFailure = {
          reasonCode: startupRes.reasonCode,
          diagnosticTitle: startupRes.diagnosticTitle,
          leadMessage: startupRes.leadMessage,
          diagnosticMessage: startupRes.diagnosticMessage,
        };
      }
    } catch (startupErr: any) {
      pendingStartupStorageFailure = {
        reasonCode: 'error',
        diagnosticTitle: 'Erreur d’accès au répertoire synchronisé',
        diagnosticMessage: `Diagnostic : La vérification initiale du répertoire a échoué.\nDétail : ${startupErr?.message || String(startupErr)}\nMarche à suivre : Cliquez sur « Autoriser l'accès au dossier… » ou fermez cette fenêtre pour continuer en mémoire locale.`,
      };
    }
  } else if (window.StandaloneStorage?.autoConnectAndSync) {
    try {
      const autoRes = await window.StandaloneStorage.autoConnectAndSync();
      if (autoRes?.updatedFromRemote || autoRes?.synced) {
        reloadActiveAgendaFromOfflineDB();
      }
      updateStorageSecurityUI();
    } catch (autoErr) {
      console.warn('[App][autoConnectAndSync]', autoErr);
    }
  }

  setupAutosaveTimer();
  initMultiCriteriaDropdowns();
  initReorderableMenus();
  initMainMenuHybridUI();
  setupParentTreePicker();
  setupTouchTooltips();
  setupTouchTwoFingerTextUnlock();
  setupRevisionNoticeUI();
  syncStickyHeaderOffsets();
  setupHeaderStickyResizeObserver();

  // 1. Bouton Logo (Popup tooltip au survol / clic)
  const logo = document.getElementById('brand-logo');
  if (logo) {
    logo.addEventListener('click', () => {
      const rawRev =
        win.AppRevisionMonitor?.getCurrentStampFromDOM()?.revisionId || `v${APP_VERSION}`;
      const rev = rawRev.startsWith('v') ? rawRev : `v${rawRev}`;
      showToast(`Mes Agendas Autonomes ${rev} — Prêt.`, 'info');
    });
  }

  document.getElementById('btn-header-succinct-tree')?.addEventListener('click', toggleGlobalSuccinctSubElementsUI);
  document.getElementById('btn-header-dnd-nesting')?.addEventListener('click', toggleDndNestingModeUI);

  // 2. Cases à cocher d'affichage explicite (Prompt 03 — Sections 2 & 3)
  const checkHideCompleted = document.getElementById('check-hide-completed') as HTMLInputElement | null;
  if (checkHideCompleted) {
    checkHideCompleted.checked = !AppState.hideCompleted;
    checkHideCompleted.addEventListener('change', (e) => {
      const showCompleted = Boolean((e.target as HTMLInputElement).checked);
      AppState.hideCompleted = win.AgendaLogic?.resolveHideCompletedFromShowCheckbox
        ? win.AgendaLogic.resolveHideCompletedFromShowCheckbox(showCompleted)
        : resolveHideCompletedFromShowCheckbox(showCompleted);
      renderActiveView();
    });
  }

  const checkHideOccurrences = document.getElementById('check-hide-occurrences') as HTMLInputElement | null;
  if (checkHideOccurrences) {
    checkHideOccurrences.checked = !AppState.hideRecurrences;
    checkHideOccurrences.addEventListener('change', (e) => {
      const showOccurrences = Boolean((e.target as HTMLInputElement).checked);
      AppState.hideRecurrences = win.AgendaLogic?.resolveHideRecurrencesFromShowCheckbox
        ? win.AgendaLogic.resolveHideRecurrencesFromShowCheckbox(showOccurrences)
        : resolveHideRecurrencesFromShowCheckbox(showOccurrences);
      try {
        localStorage.setItem(STORAGE_KEY_SHOW_OCCURRENCES, showOccurrences ? '1' : '0');
        localStorage.setItem(STORAGE_KEY_HIDE_OCCURRENCES, AppState.hideRecurrences ? '1' : '0');
      } catch {
        // Ignore
      }
      renderActiveView();
    });
  }

  // 3. Liaison ordonnée de l'ensemble des contrôleurs de vues et de modales
  bindHeaderToggleExpandAllButton();
  bindSelectAllCheckboxEvents();
  bindModalManagerEvents();
  bindStartupStorageErrorModalEvents();
  bindAgendasManagerModalEvents();
  bindStorageVaultAndConflictEvents();
  updateStorageSecurityUI();
  bindCalendarNavigationButtons();
  bindElementMediaVoiceAndBulkEvents();
  bindSettingsDirectoryAndSortEvents();
  bindMainMenuSearchFilterAndPrintEvents();
  bindDisplaySizesModalEvents();
  bindModulesSelectionModalEvents();
  bindEtatsManagerModalEvents();
  bindExcelImportModalEvents();
  bindGoogleSheetsModalEvents();
  bindFormDraftAutosaveEvents();

  // Vidage propre de la sauvegarde temporisée et des brouillons de formulaires sur masquage / fermeture
  window.addEventListener('pagehide', () => {
    flushActiveFormDraftsNow();
    void win.OfflineDB?.flushPendingSaves?.();
    appPowerGovernor.enterSleep();
  });
  window.addEventListener('beforeunload', (e) => {
    flushActiveFormDraftsNow();
    void win.OfflineDB?.flushPendingSaves?.();
    const pendingOps = win.StandaloneStorage?.getStatus?.()?.pendingOperations || 0;
    const pendingLocalFlush = Boolean(win.OfflineDB?.hasPendingSaves?.());
    if (pendingOps > 0 || pendingLocalFlush) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  // Initialisation des interactions du zoom interactif mensuel & hebdomadaire + redimensionnement viewport mensuel
  setupMonthlyZoomInteractions();
  setupWeeklyZoomInteractions();
  setupViewportResizeSync();
  syncVisualViewportSafeArea();
  setupVirtualKeyboardScrollManagement();
  AppState.allowDndNesting = loadSavedDndNesting();
  syncDndNestingButtonsUI();

  // Démarrage silencieux direct sur le dernier agenda actif (v1.7.1.7 autonome)
  if (AppState.parametres?.max_server_backups) {
    win.StandaloneStorage?.setMaxServerBackups?.(AppState.parametres.max_server_backups);
  }
  applyTheme(AppState.parametres?.theme || 'sombre', false);
  applyElementColorCriterionToDOM(AppState.parametres?.element_color_criterion);
  applyElementFrameHeightToDOM(AppState.parametres?.element_frame_height);
  applyViewTypographyToDOM(AppState.parametres?.view_font_family, AppState.parametres?.view_font_size);
  applyDisplaySizesToDOM(
    AppState.parametres?.menu_button_scale,
    AppState.parametres?.checkbox_size,
    AppState.parametres?.collapse_button_size,
    AppState.parametres?.element_badge_button_scale
  );
  applySavedCalendarZoomsToDOM();
  getUiCoreCallbacks().syncModuleVisibilityInDom?.();
  refreshDynamicRefControls();
  updateHeaderUI();
  AppState.lastRenderedViewKey = null;
  resetAllListAndDailyExpandedCards();
  renderActiveView();
  updateStorageSecurityUI();

  // Démarrage automatique de la dictée vocale rapide si ?action=dictee est présent dans l'URL (query ou hash)
  const hasDicteeUrlParam =
    INITIAL_DICTEE_REQUESTED ||
    shouldAutoStartVoiceDictation(window.location.search, window.location.hash);
  if (!win.__autoDicteeTriggered && hasDicteeUrlParam) {
    win.__autoDicteeTriggered = true;
    const launchAutoVoice = () => {
      unlockAudioPlaybackContext();
      triggerQuickVoiceElement({ autoStarted: true, retryCount: 0 });
    };
    const onFirstGesture = () => {
      unlockAudioPlaybackContext();
    };
    window.addEventListener('pointerdown', onFirstGesture, { once: true, passive: true });
    window.addEventListener('keydown', onFirstGesture, { once: true, passive: true });

    if (document.visibilityState === 'visible') {
      setTimeout(launchAutoVoice, 60);
    } else {
      const onVisible = () => {
        if (document.visibilityState === 'visible') {
          document.removeEventListener('visibilitychange', onVisible);
          setTimeout(launchAutoVoice, 60);
        }
      };
      document.addEventListener('visibilitychange', onVisible);
    }
  }

  // Déverrouillage du coffre-fort uniquement si le Mode 3 (Code PIN maître) est explicitement verrouillé
  const bootVaultSummary = win.StandaloneStorage?.getVaultSummary?.();
  if (bootVaultSummary?.locked && bootVaultSummary?.persistenceMode === 'pin') {
    openModal('modal-vault-unlock');
  } else {
    await restorePendingFormDraftsAfterBoot();
    if (pendingStartupStorageFailure) {
      openStartupStorageErrorModal(pendingStartupStorageFailure);
    }
  }
}

export function bootAgendaApp(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (relaySilentOAuthIframeCallbackIfPresent() || relayOneDriveOAuthPopupCallbackIfPresent()) return;
  const win = window as any;
  if (win.__agendaAppBooted) return;
  win.__agendaAppBooted = true;
  registerAllModalCallbacks();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      void initApp();
    });
  } else {
    void initApp();
  }
}
