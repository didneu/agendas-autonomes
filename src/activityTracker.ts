/**
 * @file activityTracker.ts
 * @description Suivi centralisé et réactif des opérations en cours (Modification 02) :
 * - Catégorie `hourglass` (sablier animé) : connexions (`connect`), synchronisations (`sync`),
 *   déverrouillages du coffre-fort (`unlock`).
 * - Catégorie `io` (indicateur animé Lecture / Écriture) : toutes les autres opérations
 *   de lecture (`read`) et d'écriture (`write`) des données (JSON, IndexedDB, ZIP, Excel, Sheets, PDF).
 *
 * Totalement découplé du DOM pour les tests unitaires Node (`tsx --test`) et exposé
 * sur `window.AppActivityTracker` côté navigateur sans jamais retarder les Promises métier.
 */

export type ActivityOperationKind = 'connect' | 'sync' | 'unlock' | 'read' | 'write';

export interface ActiveOperationEntry {
  id: number;
  kind: ActivityOperationKind;
  label: string;
  startedAtMs: number;
}

export interface ActivitySnapshot {
  anyActive: boolean;
  hourglassActive: boolean;
  hourglassKind: 'connect' | 'sync' | 'unlock' | null;
  hourglassLabel: string;
  hourglassCount: number;
  ioActive: boolean;
  ioDirection: 'read' | 'write' | 'read_write' | null;
  ioLabel: string;
  readCount: number;
  writeCount: number;
}

export interface ActivityTrackerOptions {
  /** Durée minimale d'affichage visuel (ms), 0 par défaut pour arrêt immédiat dès la fin de l'opération. */
  minVisualHoldMs?: number;
  /** Horloge injectable pour tests déterministes. */
  now?: () => number;
}

const DEFAULT_LABELS: Record<ActivityOperationKind, string> = {
  connect: 'Lecture/Écriture en cours...',
  sync: 'Lecture/Écriture en cours...',
  unlock: 'Lecture/Écriture en cours...',
  read: 'Lecture/Écriture en cours...',
  write: 'Lecture/Écriture en cours...',
};

function isHourglassKind(kind: ActivityOperationKind): kind is 'connect' | 'sync' | 'unlock' {
  return kind === 'connect' || kind === 'sync' || kind === 'unlock';
}

export class ActivityTracker {
  private readonly minVisualHoldMs: number;
  private readonly now: () => number;
  private nextId = 1;
  private readonly activeOps = new Map<number, ActiveOperationEntry>();
  private readonly releaseTimers = new Set<ReturnType<typeof setTimeout>>();
  private readonly listeners = new Set<(snapshot: ActivitySnapshot) => void>();

  constructor(options?: ActivityTrackerOptions) {
    this.minVisualHoldMs = Math.max(0, options?.minVisualHoldMs ?? 0);
    this.now = options?.now ?? (() => Date.now());
  }

  getSnapshot(): ActivitySnapshot {
    let latestHourglass: ActiveOperationEntry | null = null;
    let hourglassCount = 0;
    let latestIo: ActiveOperationEntry | null = null;
    let readCount = 0;
    let writeCount = 0;

    for (const entry of this.activeOps.values()) {
      if (isHourglassKind(entry.kind)) {
        hourglassCount += 1;
        if (!latestHourglass || entry.id >= latestHourglass.id) {
          latestHourglass = entry;
        }
      } else {
        if (entry.kind === 'read') readCount += 1;
        if (entry.kind === 'write') writeCount += 1;
        if (!latestIo || entry.id >= latestIo.id) {
          latestIo = entry;
        }
      }
    }

    const ioActive = readCount > 0 || writeCount > 0;
    let ioDirection: ActivitySnapshot['ioDirection'] = null;
    if (readCount > 0 && writeCount > 0) {
      ioDirection = 'read_write';
    } else if (writeCount > 0) {
      ioDirection = 'write';
    } else if (readCount > 0) {
      ioDirection = 'read';
    }

    let ioLabel = '';
    if (ioActive) {
      if (latestIo?.label) {
        ioLabel = latestIo.label;
      } else {
        ioLabel = 'Lecture/Écriture en cours...';
      }
    }

    return {
      anyActive: hourglassCount > 0 || ioActive,
      hourglassActive: hourglassCount > 0,
      hourglassKind: latestHourglass ? (latestHourglass.kind as 'connect' | 'sync' | 'unlock') : null,
      hourglassLabel: latestHourglass ? latestHourglass.label : '',
      hourglassCount,
      ioActive,
      ioDirection,
      ioLabel,
      readCount,
      writeCount,
    };
  }

  subscribe(listener: (snapshot: ActivitySnapshot) => void): () => void {
    this.listeners.add(listener);
    try {
      listener(this.getSnapshot());
    } catch {
      // Ignorer erreurs d'écouteur
    }
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      try {
        listener(snap);
      } catch {
        // Ignorer erreurs d'écouteur
      }
    }
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      try {
        window.dispatchEvent(new CustomEvent('app-activity-change', { detail: snap }));
      } catch {
        // Environnement sans CustomEvent
      }
    }
  }

  beginOperation(kind: ActivityOperationKind, customLabel?: string): () => void {
    const id = this.nextId++;
    const startedAtMs = this.now();
    const label = (customLabel || '').trim() || DEFAULT_LABELS[kind];
    this.activeOps.set(id, { id, kind, label, startedAtMs });
    this.emit();

    let ended = false;
    return () => {
      if (ended) return;
      ended = true;
      const elapsed = Math.max(0, this.now() - startedAtMs);
      const remainingHold = this.minVisualHoldMs - elapsed;
      if (remainingHold <= 0) {
        if (this.activeOps.delete(id)) {
          this.emit();
        }
        return;
      }
      const timer = setTimeout(() => {
        this.releaseTimers.delete(timer);
        if (this.activeOps.delete(id)) {
          this.emit();
        }
      }, remainingHold);
      this.releaseTimers.add(timer);
    };
  }

  /**
   * Suit une Promise ou fonction asynchrone en affichant immédiatement l'indicateur animé approprié,
   * sans ajouter AUCUN délai sur la résolution/rejet de la Promise métier.
   */
  async trackPromise<T>(
    kind: ActivityOperationKind,
    label: string | undefined,
    work: Promise<T> | (() => Promise<T> | T)
  ): Promise<T> {
    const done = this.beginOperation(kind, label);
    try {
      const promise = typeof work === 'function' ? work() : work;
      return await promise;
    } finally {
      done();
    }
  }

  /**
   * Déclenche une impulsion visuelle brève pour les opérations synchrones (ex: génération fichier local).
   */
  pulseOperation(kind: ActivityOperationKind, label?: string): void {
    const done = this.beginOperation(kind, label);
    done();
  }

  disposeAll(): void {
    for (const t of this.releaseTimers) {
      clearTimeout(t);
    }
    this.releaseTimers.clear();
    if (this.activeOps.size > 0) {
      this.activeOps.clear();
      this.emit();
    }
  }
}

export const appActivityTracker = new ActivityTracker();

if (typeof window !== 'undefined') {
  (window as unknown as { AppActivityTracker: ActivityTracker }).AppActivityTracker = appActivityTracker;
}

export default appActivityTracker;
