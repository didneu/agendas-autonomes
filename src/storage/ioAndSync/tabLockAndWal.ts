/**
 * @file src/storage/ioAndSync/tabLockAndWal.ts
 * @description Étape 2 (Propositions 1 & 4) — Protection transactionnelle locale :
 *   1. Coordination exclusive inter-onglets (`withCrossTabStorageLock`) via `navigator.locks`
 *      avec repli automatique par bail atomique `localStorage` (anti-deadlock à expiration TTL).
 *   2. Journal de secours instantané (Write-Ahead Log — `WalJournalStore`) dans `IndexedDB` +
 *      pointeur synchrone d'urgence `localStorage` rejoué automatiquement au démarrage après crash.
 *   3. Persistance continue des brouillons de formulaires ouverts (`FormDraftStore`).
 */

import type {
  AgendaElement,
  AgendaReferenceTables,
  MediaAttachment,
  Parametres,
  Personne,
} from '../../logic.ts';
import { sanitizeAgendaId } from '../../logic.ts';
import {
  getSafeLocalStorage,
  type StandaloneIdbStore,
} from '../connection/idbAndConnectionHelpers.ts';

// ============================================================================
// 1. COORDINATION EXCLUSIVE INTER-ONGLETS (`navigator.locks` + BAIL DE REPLI)
// ============================================================================

export const CROSS_TAB_LOCK_PREFIX = 'mes_agendas_v172_lock:';
export const TAB_LEASE_LS_PREFIX = 'mes_agendas_v172_tab_lease:';

const DEFAULT_LEASE_TTL_MS = 8_000;
const DEFAULT_LEASE_HEARTBEAT_MS = 1_500;
const DEFAULT_LEASE_WAIT_TIMEOUT_MS = 12_000;
const DEFAULT_LEASE_POLL_MS = 18;

export interface CrossTabLockOptions {
  leaseTtlMs?: number;
  waitTimeoutMs?: number;
  forceFallbackLease?: boolean;
}

interface StoredTabLeaseRecord {
  token: string;
  ownerId: string;
  acquiredAtMs: number;
  expiresAtMs: number;
}

interface NavigatorLocksLike {
  request: <R>(
    name: string,
    options: { mode: 'exclusive' | 'shared' },
    callback: (lock: unknown) => Promise<R>
  ) => Promise<R>;
}

const inProcessResourceQueues = new Map<string, Promise<unknown>>();
let fallbackLeaseTokenCounter = 0;

function sanitizeLockResourceKey(resourceKey: string): string {
  return String(resourceKey || 'global')
    .trim()
    .replace(/[^a-zA-Z0-9_:.-]/g, '_')
    .slice(0, 120) || 'global';
}

function enqueueInProcess<R>(safeKey: string, operation: () => Promise<R>): Promise<R> {
  const previous = inProcessResourceQueues.get(safeKey) ?? Promise.resolve();
  const run = previous.then(
    () => operation(),
    () => operation()
  );
  const cleanup = (): void => {
    if (inProcessResourceQueues.get(safeKey) === tracked) {
      inProcessResourceQueues.delete(safeKey);
    }
  };
  const tracked = run.then(cleanup, cleanup);
  inProcessResourceQueues.set(safeKey, tracked);
  return run;
}

function readLeaseRecord(ls: Storage, leaseKey: string): StoredTabLeaseRecord | null {
  try {
    const raw = ls.getItem(leaseKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredTabLeaseRecord>;
    if (
      !parsed ||
      typeof parsed.token !== 'string' ||
      typeof parsed.expiresAtMs !== 'number' ||
      !Number.isFinite(parsed.expiresAtMs)
    ) {
      return null;
    }
    return {
      token: parsed.token,
      ownerId: typeof parsed.ownerId === 'string' ? parsed.ownerId : '',
      acquiredAtMs: typeof parsed.acquiredAtMs === 'number' ? parsed.acquiredAtMs : 0,
      expiresAtMs: parsed.expiresAtMs,
    };
  } catch {
    return null;
  }
}

async function runWithLocalStorageLeaseFallback<R>(
  safeKey: string,
  ownerId: string,
  operation: () => Promise<R>,
  options?: CrossTabLockOptions
): Promise<R> {
  const ttlMs = Math.max(500, Math.trunc(options?.leaseTtlMs ?? DEFAULT_LEASE_TTL_MS));
  const waitTimeoutMs = Math.max(200, Math.trunc(options?.waitTimeoutMs ?? DEFAULT_LEASE_WAIT_TIMEOUT_MS));

  return enqueueInProcess(safeKey, async () => {
    const ls = getSafeLocalStorage();
    if (!ls) {
      return operation();
    }

    const leaseKey = `${TAB_LEASE_LS_PREFIX}${safeKey}`;
    const token = `${ownerId || 'inst'}_${Date.now().toString(36)}_${++fallbackLeaseTokenCounter}`;
    const deadlineMs = Date.now() + waitTimeoutMs;
    let acquired = false;

    while (Date.now() < deadlineMs) {
      const now = Date.now();
      const current = readLeaseRecord(ls, leaseKey);
      if (!current || current.expiresAtMs <= now) {
        const candidate: StoredTabLeaseRecord = {
          token,
          ownerId: ownerId || 'inst',
          acquiredAtMs: now,
          expiresAtMs: now + ttlMs,
        };
        try {
          ls.setItem(leaseKey, JSON.stringify(candidate));
          const verify = readLeaseRecord(ls, leaseKey);
          if (!verify || verify.token === token) {
            acquired = true;
            break;
          }
        } catch {
          // Quota ou restriction localStorage : exécution directe sérialisée en mémoire
          acquired = false;
          break;
        }
      }
      await new Promise((r) => setTimeout(r, DEFAULT_LEASE_POLL_MS));
    }

    if (!acquired) {
      const now = Date.now();
      try {
        ls.setItem(
          leaseKey,
          JSON.stringify({
            token,
            ownerId: ownerId || 'inst',
            acquiredAtMs: now,
            expiresAtMs: now + ttlMs,
          } satisfies StoredTabLeaseRecord)
        );
        acquired = true;
      } catch {
        acquired = false;
      }
    }

    let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
    if (acquired) {
      const beatMs = Math.max(200, Math.min(DEFAULT_LEASE_HEARTBEAT_MS, Math.floor(ttlMs / 3)));
      heartbeatTimer = setInterval(() => {
        try {
          const check = readLeaseRecord(ls, leaseKey);
          if (check && check.token === token) {
            ls.setItem(
              leaseKey,
              JSON.stringify({
                ...check,
                expiresAtMs: Date.now() + ttlMs,
              } satisfies StoredTabLeaseRecord)
            );
          }
        } catch {
          // ignore
        }
      }, beatMs);
      if (heartbeatTimer && typeof (heartbeatTimer as { unref?: () => void }).unref === 'function') {
        (heartbeatTimer as { unref: () => void }).unref();
      }
    }

    try {
      return await operation();
    } finally {
      if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
      }
      if (acquired) {
        try {
          const check = readLeaseRecord(ls, leaseKey);
          if (check && check.token === token) {
            ls.removeItem(leaseKey);
          }
        } catch {
          // ignore
        }
      }
    }
  });
}

/**
 * Exécute `operation` sous verrou exclusif inter-onglets (`navigator.locks` avec mode `'exclusive'`,
 * ou bail atomique `localStorage` à expiration automatique si `navigator.locks` est indisponible).
 */
export async function withCrossTabStorageLock<R>(
  resourceKey: string,
  ownerId: string,
  operation: () => Promise<R>,
  options?: CrossTabLockOptions
): Promise<R> {
  const safeKey = sanitizeLockResourceKey(resourceKey);
  const navLocks =
    !options?.forceFallbackLease &&
    typeof navigator !== 'undefined' &&
    navigator &&
    'locks' in navigator &&
    navigator.locks &&
    typeof (navigator.locks as NavigatorLocksLike).request === 'function'
      ? (navigator.locks as NavigatorLocksLike)
      : null;

  if (navLocks) {
    let operationStarted = false;
    try {
      return await navLocks.request(
        `${CROSS_TAB_LOCK_PREFIX}${safeKey}`,
        { mode: 'exclusive' },
        async () => {
          operationStarted = true;
          return operation();
        }
      );
    } catch (err) {
      if (operationStarted) {
        throw err;
      }
      // Contexte opaque / iframe restreint refusant navigator.locks : repli transparent sur le bail localStorage
    }
  }

  return runWithLocalStorageLeaseFallback(safeKey, ownerId, operation, options);
}

// ============================================================================
// 2. JOURNAL DE SECOURS INSTANTANÉ (WRITE-AHEAD LOG — `WalJournalStore`)
// ============================================================================

export const WAL_IDB_KEY_PREFIX = 'wal_v1:';
export const WAL_LS_KEY_PREFIX = 'mes_agendas_v172_wal:';
const MAX_EMERGENCY_LS_WAL_CHARS = 480_000;

export interface WalAgendaSnapshot {
  agendaId: string;
  nom: string;
  parametres: Parametres;
  personnes: Personne[];
  elements: AgendaElement[];
  refTables?: AgendaReferenceTables;
  deletedPersonIds?: number[];
  deletedElementIds?: number[];
  revision?: number;
  updatedAt: string;
}

export interface WalJournalEntry {
  walVersion: 1;
  walSeq: number;
  agendaId: string;
  savedAtIso: string;
  savedAtMs: number;
  record: WalAgendaSnapshot;
  deletedPersonIds: number[];
  deletedElementIds: number[];
}

let monotonicWalSeq = 0;

function nextMonotonicWalSeq(): number {
  const candidate = Date.now() * 100;
  monotonicWalSeq = candidate > monotonicWalSeq ? candidate : monotonicWalSeq + 1;
  return monotonicWalSeq;
}

function parseWalEntryJson(raw: string | null | undefined): WalJournalEntry | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw) as Partial<WalJournalEntry>;
    if (
      !parsed ||
      parsed.walVersion !== 1 ||
      typeof parsed.agendaId !== 'string' ||
      !parsed.agendaId.trim() ||
      !parsed.record ||
      typeof parsed.record !== 'object'
    ) {
      return null;
    }
    const cleanId = sanitizeAgendaId(parsed.agendaId);
    if (!cleanId) return null;
    return {
      walVersion: 1,
      walSeq: typeof parsed.walSeq === 'number' && Number.isFinite(parsed.walSeq) ? parsed.walSeq : 1,
      agendaId: cleanId,
      savedAtIso: typeof parsed.savedAtIso === 'string' ? parsed.savedAtIso : new Date().toISOString(),
      savedAtMs: typeof parsed.savedAtMs === 'number' && Number.isFinite(parsed.savedAtMs) ? parsed.savedAtMs : 0,
      record: parsed.record as WalAgendaSnapshot,
      deletedPersonIds: Array.isArray(parsed.deletedPersonIds)
        ? parsed.deletedPersonIds.map((n) => Math.trunc(Number(n))).filter((n) => Number.isFinite(n) && n >= 1)
        : [],
      deletedElementIds: Array.isArray(parsed.deletedElementIds)
        ? parsed.deletedElementIds.map((n) => Math.trunc(Number(n))).filter((n) => Number.isFinite(n) && n >= 1)
        : [],
    };
  } catch {
    return null;
  }
}

export class WalJournalStore {
  private readonly idb: StandaloneIdbStore;
  private readonly latestSeqByAgenda = new Map<string, number>();

  constructor(idb: StandaloneIdbStore) {
    this.idb = idb;
  }

  /**
   * Inscrit immédiatement la mutation dans le journal WAL (`localStorage` synchrone + `IndexedDB`)
   * AVANT tout délai de debounce ou d'écriture disque/réseau.
   */
  stageMutation(input: {
    agendaId: string;
    record: WalAgendaSnapshot;
    deletedPersonIds?: number[];
    deletedElementIds?: number[];
  }): { walSeq: number; persistedIdbPromise: Promise<void> } {
    const cleanId = sanitizeAgendaId(input.agendaId || input.record.agendaId);
    const nowMs = Date.now();
    const walSeq = nextMonotonicWalSeq();
    this.latestSeqByAgenda.set(cleanId, walSeq);

    const entry: WalJournalEntry = {
      walVersion: 1,
      walSeq,
      agendaId: cleanId,
      savedAtIso: new Date(nowMs).toISOString(),
      savedAtMs: nowMs,
      record: structuredClone({
        ...input.record,
        agendaId: cleanId,
      }),
      deletedPersonIds: Array.from(
        new Set<number>(
          [...(input.record.deletedPersonIds || []), ...(input.deletedPersonIds || [])]
            .map((n) => Math.trunc(Number(n)))
            .filter((n) => Number.isFinite(n) && n >= 1)
        )
      ),
      deletedElementIds: Array.from(
        new Set<number>(
          [...(input.record.deletedElementIds || []), ...(input.deletedElementIds || [])]
            .map((n) => Math.trunc(Number(n)))
            .filter((n) => Number.isFinite(n) && n >= 1)
        )
      ),
    };

    const serialized = JSON.stringify(entry);
    const ls = getSafeLocalStorage();
    if (ls && serialized.length <= MAX_EMERGENCY_LS_WAL_CHARS) {
      try {
        ls.setItem(`${WAL_LS_KEY_PREFIX}${cleanId}`, serialized);
      } catch {
        // Quota localStorage atteint : IndexedDB prend le relais intégral
      }
    }

    const persistedIdbPromise = this.idb
      .putKeyVal(`${WAL_IDB_KEY_PREFIX}${cleanId}`, serialized)
      .catch(() => {});

    return { walSeq, persistedIdbPromise };
  }

  /**
   * Acquitte et purge l'entrée WAL d'un agenda uniquement si aucune mutation plus récente
   * (`latestSeq > upToWalSeq`) n'a été enregistrée entre-temps.
   */
  async commitMutation(agendaId: string, upToWalSeq?: number): Promise<boolean> {
    const cleanId = sanitizeAgendaId(agendaId);
    if (!cleanId) return false;
    const latestInMem = this.latestSeqByAgenda.get(cleanId);
    if (
      typeof upToWalSeq === 'number' &&
      typeof latestInMem === 'number' &&
      latestInMem > upToWalSeq
    ) {
      return false;
    }

    if (typeof upToWalSeq === 'number') {
      const storedRaw = await this.idb.getKeyVal(`${WAL_IDB_KEY_PREFIX}${cleanId}`);
      const storedParsed = parseWalEntryJson(storedRaw);
      if (storedParsed && storedParsed.walSeq > upToWalSeq) {
        return false;
      }
    }

    this.latestSeqByAgenda.delete(cleanId);
    const ls = getSafeLocalStorage();
    if (ls) {
      try {
        const rawLs = ls.getItem(`${WAL_LS_KEY_PREFIX}${cleanId}`);
        const parsedLs = parseWalEntryJson(rawLs);
        if (!parsedLs || typeof upToWalSeq !== 'number' || parsedLs.walSeq <= upToWalSeq) {
          ls.removeItem(`${WAL_LS_KEY_PREFIX}${cleanId}`);
        }
      } catch {
        // ignore
      }
    }
    await this.idb.deleteKeyVal(`${WAL_IDB_KEY_PREFIX}${cleanId}`).catch(() => {});
    return true;
  }

  async listUncommittedEntries(): Promise<WalJournalEntry[]> {
    const byAgenda = new Map<string, WalJournalEntry>();
    const consider = (candidate: WalJournalEntry | null): void => {
      if (!candidate) return;
      const existing = byAgenda.get(candidate.agendaId);
      if (
        !existing ||
        candidate.walSeq > existing.walSeq ||
        (candidate.walSeq === existing.walSeq && candidate.savedAtMs >= existing.savedAtMs)
      ) {
        byAgenda.set(candidate.agendaId, candidate);
      }
    };

    const ls = getSafeLocalStorage();
    if (ls) {
      try {
        for (let i = 0; i < ls.length; i++) {
          const k = ls.key(i);
          if (k && k.startsWith(WAL_LS_KEY_PREFIX)) {
            consider(parseWalEntryJson(ls.getItem(k)));
          }
        }
      } catch {
        // ignore
      }
    }

    const idbItems = await this.idb.listKeyValsByPrefix(WAL_IDB_KEY_PREFIX).catch(() => []);
    for (const item of idbItems) {
      consider(parseWalEntryJson(item.value));
    }

    return Array.from(byAgenda.values()).sort((a, b) => a.walSeq - b.walSeq);
  }

  async clearAll(): Promise<void> {
    this.latestSeqByAgenda.clear();
    const ls = getSafeLocalStorage();
    if (ls) {
      try {
        const keysToRemove: string[] = [];
        for (let i = 0; i < ls.length; i++) {
          const k = ls.key(i);
          if (k && k.startsWith(WAL_LS_KEY_PREFIX)) {
            keysToRemove.push(k);
          }
        }
        for (const k of keysToRemove) {
          ls.removeItem(k);
        }
      } catch {
        // ignore
      }
    }
    await this.idb.deleteKeyValsByPrefix(WAL_IDB_KEY_PREFIX).catch(() => {});
  }
}

// ============================================================================
// 3. PERSISTANCE CONTINUE DES BROUILLONS DE FORMULAIRES (`FormDraftStore`)
// ============================================================================

export type PersistedFormDraftKind = 'element' | 'personne';

export const FORM_DRAFT_IDB_PREFIX = 'form_draft_v1:';
export const FORM_DRAFT_LS_PREFIX = 'mes_agendas_v172_form_draft:';
const MAX_DRAFT_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_LS_DRAFT_CHARS = 240_000;

export interface PersistedFormDraftEnvelope<TPayload = Record<string, unknown>> {
  draftVersion: 1;
  agendaId: string;
  formKind: PersistedFormDraftKind;
  updatedAtMs: number;
  updatedAtIso: string;
  baselineSignature: string;
  mediasTrimmedInLs?: boolean;
  payload: TPayload;
}

function buildDraftKeySuffix(agendaId: string, formKind: PersistedFormDraftKind): string {
  const cleanId = sanitizeAgendaId(agendaId || 'nouvel_agenda') || 'nouvel_agenda';
  const safeKind: PersistedFormDraftKind = formKind === 'personne' ? 'personne' : 'element';
  return `${cleanId}:${safeKind}`;
}

function parseDraftEnvelope<TPayload = Record<string, unknown>>(
  raw: string | null | undefined
): PersistedFormDraftEnvelope<TPayload> | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PersistedFormDraftEnvelope<TPayload>>;
    if (
      !parsed ||
      parsed.draftVersion !== 1 ||
      typeof parsed.agendaId !== 'string' ||
      (parsed.formKind !== 'element' && parsed.formKind !== 'personne') ||
      typeof parsed.updatedAtMs !== 'number' ||
      !parsed.payload ||
      typeof parsed.payload !== 'object'
    ) {
      return null;
    }
    if (Date.now() - parsed.updatedAtMs > MAX_DRAFT_AGE_MS) {
      return null;
    }
    return {
      draftVersion: 1,
      agendaId: sanitizeAgendaId(parsed.agendaId) || 'nouvel_agenda',
      formKind: parsed.formKind,
      updatedAtMs: parsed.updatedAtMs,
      updatedAtIso: typeof parsed.updatedAtIso === 'string' ? parsed.updatedAtIso : new Date(parsed.updatedAtMs).toISOString(),
      baselineSignature: typeof parsed.baselineSignature === 'string' ? parsed.baselineSignature : '',
      ...(parsed.mediasTrimmedInLs ? { mediasTrimmedInLs: true } : {}),
      payload: parsed.payload as TPayload,
    };
  } catch {
    return null;
  }
}

function stripHeavyMediasForEmergencyLs<TPayload>(
  envelope: PersistedFormDraftEnvelope<TPayload>
): string {
  const clone = structuredClone(envelope) as PersistedFormDraftEnvelope<Record<string, unknown>>;
  if (Array.isArray(clone.payload?.medias)) {
    const keptMedias = (clone.payload.medias as MediaAttachment[]).filter(
      (m) => typeof m?.dataUrl === 'string' && m.dataUrl.length <= 32_000
    );
    clone.payload.medias = keptMedias;
    clone.mediasTrimmedInLs = true;
  }
  return JSON.stringify(clone);
}

export class FormDraftStore {
  private readonly idb: StandaloneIdbStore;

  constructor(idb: StandaloneIdbStore) {
    this.idb = idb;
  }

  saveDraft<TPayload = Record<string, unknown>>(input: {
    agendaId: string;
    formKind: PersistedFormDraftKind;
    baselineSignature: string;
    payload: TPayload;
  }): Promise<void> {
    const cleanId = sanitizeAgendaId(input.agendaId || 'nouvel_agenda') || 'nouvel_agenda';
    const suffix = buildDraftKeySuffix(cleanId, input.formKind);
    const nowMs = Date.now();
    const envelope: PersistedFormDraftEnvelope<TPayload> = {
      draftVersion: 1,
      agendaId: cleanId,
      formKind: input.formKind,
      updatedAtMs: nowMs,
      updatedAtIso: new Date(nowMs).toISOString(),
      baselineSignature: input.baselineSignature || '',
      payload: structuredClone(input.payload),
    };

    const fullJson = JSON.stringify(envelope);
    const ls = getSafeLocalStorage();
    if (ls) {
      try {
        const lsPayload =
          fullJson.length <= MAX_LS_DRAFT_CHARS
            ? fullJson
            : stripHeavyMediasForEmergencyLs(envelope);
        if (lsPayload.length <= MAX_LS_DRAFT_CHARS) {
          ls.setItem(`${FORM_DRAFT_LS_PREFIX}${suffix}`, lsPayload);
        }
      } catch {
        // ignore quota localStorage
      }
    }

    return this.idb
      .putKeyVal(`${FORM_DRAFT_IDB_PREFIX}${suffix}`, fullJson)
      .catch(() => {});
  }

  async loadDraft<TPayload = Record<string, unknown>>(
    agendaId: string,
    formKind: PersistedFormDraftKind
  ): Promise<PersistedFormDraftEnvelope<TPayload> | null> {
    const suffix = buildDraftKeySuffix(agendaId, formKind);
    const idbRaw = await this.idb.getKeyVal(`${FORM_DRAFT_IDB_PREFIX}${suffix}`).catch(() => null);
    const idbParsed = parseDraftEnvelope<TPayload>(idbRaw);

    let lsParsed: PersistedFormDraftEnvelope<TPayload> | null = null;
    const ls = getSafeLocalStorage();
    if (ls) {
      try {
        lsParsed = parseDraftEnvelope<TPayload>(ls.getItem(`${FORM_DRAFT_LS_PREFIX}${suffix}`));
      } catch {
        lsParsed = null;
      }
    }

    if (idbParsed && lsParsed) {
      if (lsParsed.updatedAtMs > idbParsed.updatedAtMs && !lsParsed.mediasTrimmedInLs) {
        return lsParsed;
      }
      return idbParsed;
    }
    return idbParsed ?? lsParsed;
  }

  async clearDraft(agendaId: string, formKind: PersistedFormDraftKind): Promise<void> {
    const suffix = buildDraftKeySuffix(agendaId, formKind);
    const ls = getSafeLocalStorage();
    if (ls) {
      try {
        ls.removeItem(`${FORM_DRAFT_LS_PREFIX}${suffix}`);
      } catch {
        // ignore
      }
    }
    await this.idb.deleteKeyVal(`${FORM_DRAFT_IDB_PREFIX}${suffix}`).catch(() => {});
  }

  async clearAll(): Promise<void> {
    const ls = getSafeLocalStorage();
    if (ls) {
      try {
        const keysToRemove: string[] = [];
        for (let i = 0; i < ls.length; i++) {
          const k = ls.key(i);
          if (k && k.startsWith(FORM_DRAFT_LS_PREFIX)) {
            keysToRemove.push(k);
          }
        }
        for (const k of keysToRemove) {
          ls.removeItem(k);
        }
      } catch {
        // ignore
      }
    }
    await this.idb.deleteKeyValsByPrefix(FORM_DRAFT_IDB_PREFIX).catch(() => {});
  }
}
