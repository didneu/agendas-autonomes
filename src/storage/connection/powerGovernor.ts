/**
 * @file src/storage/connection/powerGovernor.ts
 * @description Propositions 11, 12 & 14 — Gouverneur énergétique et de veille adaptative :
 * - Proposition 11 : Remplacement de la scrutation fixe toutes les 8 s par une veille adaptative
 *   (`15s -> 30s -> 60s -> 120s -> 300s -> arrêt complet` après inactivité prolongée, réarmement instantané
 *   sur activité utilisateur / retour de focus / événement natif `FileSystemObserver` / `BroadcastChannel`).
 * - Proposition 12 : Sommeil total à 0 % en arrière-plan (`document.hidden`, `pagehide`, `freeze`) :
 *   annulation immédiate de tous les minuteurs périodiques et libération du Worker inactif.
 * - Proposition 14 : Mode économie d'énergie automatique sur batterie faible (`navigator.getBattery()`,
 *   non branchée et `<= 20 %`) : espacement `x3` des vérifications secondaires d'arrière-plan,
 *   désactivation des animations décoratives non essentielles (`html[data-low-power="1"]`),
 *   sans jamais retarder la sauvegarde immédiate ou anti-rebond des éléments (`OfflineDB` / WAL / `.json`).
 */

import { defaultComputeWorkerPool } from './computeWorkerPool.ts';
import type { StorageMode } from './storageTypesAndSession.ts';

export const ADAPTIVE_SYNC_BACKOFF_STEPS_MS = [
  15_000,
  30_000,
  60_000,
  120_000,
  300_000,
] as const;

export const ADAPTIVE_SYNC_MAX_IDLE_MS = 300_000;
export const LOW_BATTERY_LEVEL_THRESHOLD = 0.20;
export const LOW_POWER_INTERVAL_MULTIPLIER = 3;
const USER_ACTIVITY_THROTTLE_MS = 2_500;
const EXTERNAL_EVENT_DEBOUNCE_MS = 220;

export interface BatteryStateSnapshot {
  supported: boolean;
  charging: boolean;
  level: number;
  lowPowerActive: boolean;
}

export interface PowerGovernorSnapshot {
  sleeping: boolean;
  lowPowerMode: boolean;
  batteryCharging: boolean;
  batteryLevel: number;
  storageMode: StorageMode;
  nativeObserverActive: boolean;
  backoffStepIndex: number;
  nextSyncDelayMs: number | null;
  pausedForInactivity: boolean;
  hasActiveSyncTimer: boolean;
  hasActiveSecondaryAutosaveTimer: boolean;
  activeTimerCount: number;
}

export type PowerGovernorListener = (snapshot: PowerGovernorSnapshot) => void;

interface BatteryManagerLike {
  charging: boolean;
  level: number;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

export class PowerAndSyncGovernor {
  private sleeping = false;
  private batterySupported = false;
  private batteryCharging = true;
  private batteryLevel = 1;
  private manualBatteryOverride: { charging: boolean; level: number } | null = null;
  private batteryBound = false;

  private storageMode: StorageMode = 'fsa';
  private nativeObserverActive = false;
  private backoffStepIndex = 0;
  private pausedForInactivity = false;
  private nextSyncDelayMs: number | null = null;
  private lastUserActivityAtMs: number;
  private lastActivitySignalHandledAtMs = 0;

  private syncTimeoutId: ReturnType<typeof setTimeout> | null = null;
  private externalEventDebounceId: ReturnType<typeof setTimeout> | null = null;
  private secondaryAutosaveIntervalId: ReturnType<typeof setInterval> | null = null;
  private baseSecondaryAutosaveMs = 5 * 60 * 1000;

  private syncCheckCallback: (() => Promise<boolean | void>) | null = null;
  private secondaryAutosaveCallback: (() => void) | null = null;
  private focusWakeCallback: (() => void) | null = null;
  private readonly listeners = new Set<PowerGovernorListener>();
  private readonly nowFn: () => number;

  constructor(options?: { now?: () => number }) {
    this.nowFn = options?.now ?? (() => Date.now());
    this.lastUserActivityAtMs = this.nowFn();
  }

  isSleeping(): boolean {
    return this.sleeping;
  }

  isLowPowerMode(): boolean {
    const charging = this.manualBatteryOverride
      ? this.manualBatteryOverride.charging
      : this.batteryCharging;
    const level = this.manualBatteryOverride
      ? this.manualBatteryOverride.level
      : this.batteryLevel;
    return !charging && Number.isFinite(level) && level >= 0 && level <= LOW_BATTERY_LEVEL_THRESHOLD;
  }

  getSecondaryIntervalMultiplier(): number {
    return this.isLowPowerMode() ? LOW_POWER_INTERVAL_MULTIPLIER : 1;
  }

  getBatterySnapshot(): BatteryStateSnapshot {
    const charging = this.manualBatteryOverride
      ? this.manualBatteryOverride.charging
      : this.batteryCharging;
    const level = this.manualBatteryOverride
      ? this.manualBatteryOverride.level
      : this.batteryLevel;
    return {
      supported: this.batterySupported || this.manualBatteryOverride !== null,
      charging,
      level,
      lowPowerActive: this.isLowPowerMode(),
    };
  }

  getSnapshot(): PowerGovernorSnapshot {
    const hasSync = this.syncTimeoutId !== null;
    const hasExternalDebounce = this.externalEventDebounceId !== null;
    const hasSecondary = this.secondaryAutosaveIntervalId !== null;
    const activeTimerCount =
      (hasSync ? 1 : 0) + (hasExternalDebounce ? 1 : 0) + (hasSecondary ? 1 : 0);
    const bat = this.getBatterySnapshot();
    return {
      sleeping: this.sleeping,
      lowPowerMode: bat.lowPowerActive,
      batteryCharging: bat.charging,
      batteryLevel: bat.level,
      storageMode: this.storageMode,
      nativeObserverActive: this.nativeObserverActive,
      backoffStepIndex: this.backoffStepIndex,
      nextSyncDelayMs: this.nextSyncDelayMs,
      pausedForInactivity: this.pausedForInactivity,
      hasActiveSyncTimer: hasSync,
      hasActiveSecondaryAutosaveTimer: hasSecondary,
      activeTimerCount,
    };
  }

  subscribe(listener: PowerGovernorListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitChange(): void {
    this.syncLowPowerDomAttribute();
    const snap = this.getSnapshot();
    for (const fn of this.listeners) {
      try {
        fn(snap);
      } catch {
        // ignore listener error
      }
    }
  }

  private syncLowPowerDomAttribute(): void {
    if (typeof document === 'undefined' || !document.documentElement) return;
    if (this.isLowPowerMode()) {
      document.documentElement.dataset.lowPower = '1';
    } else if (document.documentElement.dataset.lowPower !== undefined) {
      delete document.documentElement.dataset.lowPower;
    }
  }

  /**
   * Initialise l'écoute passive de `navigator.getBattery()` lorsque supporté par le navigateur.
   */
  async initBatteryMonitor(): Promise<void> {
    if (this.batteryBound) return;
    this.batteryBound = true;
    if (typeof navigator === 'undefined') return;
    const navWithBattery = navigator as Navigator & {
      getBattery?: () => Promise<BatteryManagerLike>;
    };
    if (typeof navWithBattery.getBattery !== 'function') return;
    try {
      const battery = await navWithBattery.getBattery();
      if (!battery || typeof battery !== 'object') return;
      this.batterySupported = true;
      const refreshFromManager = () => {
        const prevLow = this.isLowPowerMode();
        this.batteryCharging = Boolean(battery.charging);
        this.batteryLevel =
          typeof battery.level === 'number' && Number.isFinite(battery.level)
            ? Math.max(0, Math.min(1, battery.level))
            : 1;
        const nextLow = this.isLowPowerMode();
        this.syncLowPowerDomAttribute();
        if (prevLow !== nextLow) {
          this.rearmSecondaryAutosaveInterval();
          this.scheduleNextAdaptiveTick();
          this.emitChange();
        }
      };
      refreshFromManager();
      battery.addEventListener?.('chargingchange', refreshFromManager);
      battery.addEventListener?.('levelchange', refreshFromManager);
    } catch {
      // API Battery non autorisée ou absente : fonctionnement nominal
    }
  }

  /**
   * Permet de forcer un état batterie déterministe (tests unitaires et vérifications automatisées).
   */
  setManualBatteryStateForTest(state: { charging: boolean; level: number } | null): void {
    const prevLow = this.isLowPowerMode();
    this.manualBatteryOverride = state
      ? {
          charging: Boolean(state.charging),
          level: Math.max(0, Math.min(1, Number(state.level))),
        }
      : null;
    const nextLow = this.isLowPowerMode();
    this.syncLowPowerDomAttribute();
    if (prevLow !== nextLow) {
      this.rearmSecondaryAutosaveInterval();
      this.scheduleNextAdaptiveTick();
    }
    this.emitChange();
  }

  private clearAdaptiveSyncTimer(): void {
    if (this.syncTimeoutId !== null) {
      clearTimeout(this.syncTimeoutId);
      this.syncTimeoutId = null;
    }
    this.nextSyncDelayMs = null;
  }

  private clearExternalEventDebounce(): void {
    if (this.externalEventDebounceId !== null) {
      clearTimeout(this.externalEventDebounceId);
      this.externalEventDebounceId = null;
    }
  }

  private clearSecondaryAutosaveInterval(): void {
    if (this.secondaryAutosaveIntervalId !== null) {
      clearInterval(this.secondaryAutosaveIntervalId);
      this.secondaryAutosaveIntervalId = null;
    }
  }

  private rearmSecondaryAutosaveInterval(): void {
    this.clearSecondaryAutosaveInterval();
    if (this.sleeping || !this.secondaryAutosaveCallback) return;
    const effectiveDelay = Math.max(
      15_000,
      Math.round(this.baseSecondaryAutosaveMs * this.getSecondaryIntervalMultiplier())
    );
    this.secondaryAutosaveIntervalId = setInterval(() => {
      if (this.sleeping) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      this.secondaryAutosaveCallback?.();
    }, effectiveDelay);
    (this.secondaryAutosaveIntervalId as unknown as { unref?: () => void })?.unref?.();
  }

  /**
   * Configure les rappels de veille adaptative et du filet secondaire d'autosauvegarde.
   */
  configureTimers(params: {
    baseAutosaveDelayMs: number;
    storageMode?: StorageMode;
    onAdaptiveSyncCheck: () => Promise<boolean | void>;
    onSecondaryAutosaveTick: () => void;
    onWakeCheck?: () => void;
  }): void {
    this.baseSecondaryAutosaveMs = Math.max(15_000, Math.trunc(params.baseAutosaveDelayMs));
    if (params.storageMode) {
      this.storageMode = params.storageMode;
    }
    this.syncCheckCallback = params.onAdaptiveSyncCheck;
    this.secondaryAutosaveCallback = params.onSecondaryAutosaveTick;
    if (params.onWakeCheck) {
      this.focusWakeCallback = params.onWakeCheck;
    }
    this.backoffStepIndex = 0;
    this.pausedForInactivity = false;

    if (typeof document !== 'undefined' && document.hidden) {
      this.enterSleep();
      return;
    }
    this.sleeping = false;
    this.rearmSecondaryAutosaveInterval();
    this.scheduleNextAdaptiveTick();
    this.emitChange();
  }

  setActiveStorageMode(mode: StorageMode): void {
    if (this.storageMode === mode) return;
    this.storageMode = mode;
    this.backoffStepIndex = 0;
    this.pausedForInactivity = false;
    this.scheduleNextAdaptiveTick();
    this.emitChange();
  }

  /**
   * Active ou désactive l'indicateur de surveillance native du dossier local (`FileSystemObserver`).
   * Lorsqu'un observateur natif est actif, aucune scrutation périodique n'est nécessaire.
   */
  setNativeObserverActive(active: boolean): void {
    const next = Boolean(active);
    if (this.nativeObserverActive === next) return;
    this.nativeObserverActive = next;
    this.backoffStepIndex = 0;
    this.pausedForInactivity = false;
    this.scheduleNextAdaptiveTick();
    this.emitChange();
  }

  private scheduleNextAdaptiveTick(): void {
    this.clearAdaptiveSyncTimer();
    if (this.sleeping || !this.syncCheckCallback) return;
    // En mode purement local IndexedDB ('browser') ou sous surveillance native temps réel (`FileSystemObserver`),
    // 0 minuteur de scrutation périodique n'est programmé.
    if (this.storageMode === 'browser' || this.nativeObserverActive) {
      this.pausedForInactivity = false;
      return;
    }

    const now = this.nowFn();
    const idleElapsedMs = Math.max(0, now - this.lastUserActivityAtMs);
    if (
      this.backoffStepIndex >= ADAPTIVE_SYNC_BACKOFF_STEPS_MS.length - 1 &&
      idleElapsedMs >= ADAPTIVE_SYNC_MAX_IDLE_MS
    ) {
      this.pausedForInactivity = true;
      return;
    }

    this.pausedForInactivity = false;
    const clampedIdx = Math.max(
      0,
      Math.min(ADAPTIVE_SYNC_BACKOFF_STEPS_MS.length - 1, this.backoffStepIndex)
    );
    const baseStepMs = ADAPTIVE_SYNC_BACKOFF_STEPS_MS[clampedIdx];
    const scaledDelayMs = Math.round(baseStepMs * this.getSecondaryIntervalMultiplier());
    this.nextSyncDelayMs = scaledDelayMs;

    this.syncTimeoutId = setTimeout(() => {
      this.syncTimeoutId = null;
      this.nextSyncDelayMs = null;
      void this.executeAdaptiveTick();
    }, scaledDelayMs);
    (this.syncTimeoutId as unknown as { unref?: () => void })?.unref?.();
  }

  private async executeAdaptiveTick(): Promise<void> {
    if (this.sleeping || !this.syncCheckCallback) return;
    if (typeof document !== 'undefined' && document.hidden) {
      this.enterSleep();
      return;
    }
    let foundUpdate = false;
    try {
      const res = await this.syncCheckCallback();
      foundUpdate = Boolean(res);
    } catch {
      // ignore transient error
    }
    if (this.sleeping) return;

    if (foundUpdate) {
      this.backoffStepIndex = 0;
    } else if (this.backoffStepIndex < ADAPTIVE_SYNC_BACKOFF_STEPS_MS.length - 1) {
      this.backoffStepIndex++;
    }
    this.scheduleNextAdaptiveTick();
    this.emitChange();
  }

  /**
   * Signale une activité de l'utilisateur : réinitialise le recul progressif à l'état réactif (15 s)
   * et relance la veille si elle s'était arrêtée après inactivité prolongée.
   */
  notifyUserActivity(force = false): void {
    const now = this.nowFn();
    if (!force && now - this.lastActivitySignalHandledAtMs < USER_ACTIVITY_THROTTLE_MS) {
      return;
    }
    this.lastActivitySignalHandledAtMs = now;
    this.lastUserActivityAtMs = now;
    if (this.sleeping) return;

    const wasBackedOffOrPaused = this.backoffStepIndex > 0 || this.pausedForInactivity;
    this.backoffStepIndex = 0;
    if (wasBackedOffOrPaused) {
      this.pausedForInactivity = false;
      this.scheduleNextAdaptiveTick();
      this.emitChange();
    }
  }

  /**
   * Signale une modification externe détectée instantanément (`FileSystemObserver` ou `BroadcastChannel`).
   */
  notifyExternalChangeDetected(): void {
    this.lastUserActivityAtMs = this.nowFn();
    this.backoffStepIndex = 0;
    this.pausedForInactivity = false;
    if (this.sleeping) return;

    this.clearExternalEventDebounce();
    this.externalEventDebounceId = setTimeout(() => {
      this.externalEventDebounceId = null;
      if (this.sleeping) return;
      if (this.focusWakeCallback) {
        this.focusWakeCallback();
      } else if (this.syncCheckCallback) {
        void this.syncCheckCallback();
      }
      this.scheduleNextAdaptiveTick();
      this.emitChange();
    }, EXTERNAL_EVENT_DEBOUNCE_MS);
    (this.externalEventDebounceId as unknown as { unref?: () => void })?.unref?.();
  }

  /**
   * Proposition 12 : Sommeil total à 0 % dès que l'onglet passe en arrière-plan (`document.hidden`, `pagehide`, `freeze`).
   */
  enterSleep(): void {
    this.clearAdaptiveSyncTimer();
    this.clearExternalEventDebounce();
    this.clearSecondaryAutosaveInterval();
    defaultComputeWorkerPool.terminateIdleWorkers();
    if (!this.sleeping) {
      this.sleeping = true;
      this.emitChange();
    }
  }

  /**
   * Réveil propre au retour au premier plan (`visibilitychange -> visible`, `pageshow`, `resume`).
   */
  wakeUp(options?: { triggerImmediateCheck?: boolean }): void {
    const wasSleeping = this.sleeping;
    this.sleeping = false;
    this.lastUserActivityAtMs = this.nowFn();
    this.backoffStepIndex = 0;
    this.pausedForInactivity = false;
    this.rearmSecondaryAutosaveInterval();
    this.scheduleNextAdaptiveTick();
    if (wasSleeping) {
      this.emitChange();
    }
    if (options?.triggerImmediateCheck !== false && this.focusWakeCallback) {
      this.focusWakeCallback();
    }
  }

  dispose(): void {
    this.clearAdaptiveSyncTimer();
    this.clearExternalEventDebounce();
    this.clearSecondaryAutosaveInterval();
    this.syncCheckCallback = null;
    this.secondaryAutosaveCallback = null;
    this.focusWakeCallback = null;
    this.listeners.clear();
  }
}

export const appPowerGovernor = new PowerAndSyncGovernor();
