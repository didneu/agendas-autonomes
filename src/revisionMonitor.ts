/**
 * @file revisionMonitor.ts
 * @description Détection fiable des modifications / mises à jour de révision de l'application :
 * 1. Compare au démarrage la révision actuellement chargée par le navigateur (`<meta name="app-build-revision">`)
 *    avec la dernière révision acquittée dans `localStorage`. Si l'application a été modifiée et que
 *    la nouvelle révision vient d'être chargée, avertit clairement l'utilisateur dans une modale
 *    qu'il referme lui-même lorsqu'il en a pris connaissance.
 * 2. Effectue une unique vérification serveur au démarrage (`checkOnceAtStartup`) ou sur demande explicite
 *    de l'utilisateur dans le menu principal (`checkServerNow({ manual: true })`), sans aucune scrutation
 *    périodique permanente en arrière-plan.
 */

export const STORAGE_KEY_SEEN_APP_REVISION = 'mes_agendas_v1711_seen_revision_v1';

export interface AppRevisionStamp {
  revisionId: string;
  builtAtIso: string;
  buildHash?: string;
}

export interface SeenRevisionRecord {
  revisionId: string;
  builtAtIso: string;
  acknowledgedAtIso: string;
  buildHash?: string;
}

export type RevisionNoticeStatus =
  | {
      kind: 'none';
      current: AppRevisionStamp;
    }
  | {
      /** L'application a été modifiée et le navigateur exécute bien la nouvelle révision (par rapport à la précédente en cache). */
      kind: 'updated_loaded';
      current: AppRevisionStamp;
      previous: SeenRevisionRecord;
    }
  | {
      /** L'application a été modifiée sur le serveur mais l'onglet du navigateur affiche encore l'ancienne révision. */
      kind: 'stale_in_browser';
      current: AppRevisionStamp;
      serverLatest: AppRevisionStamp;
    }
  | {
      /** Vérification manuelle demandée par l'utilisateur : le navigateur est bien à jour. */
      kind: 'up_to_date_manual';
      current: AppRevisionStamp;
      checkedServer: boolean;
    };

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/**
 * Simplifie un identifiant de révision pour ne conserver que le numéro de version lisible (ex. `v1.7.1.7`),
 * tout en extrayant l'éventuel suffixe d'empreinte hérité (`v1.7.1.1-90415a3519a8` -> `{ version: 'v1.7.1.1', legacyHash: '90415a3519a8' }`).
 */
export function splitVersionAndLegacyHash(raw: string): { version: string; legacyHash: string } {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return { version: '', legacyHash: '' };
  const match = /^(v?\d+(?:\.\d+)+)(?:-([a-z0-9._-]+))?$/i.exec(trimmed);
  if (!match) {
    return { version: trimmed, legacyHash: '' };
  }
  const ver = match[1].startsWith('v') || match[1].startsWith('V') ? `v${match[1].slice(1)}` : `v${match[1]}`;
  const suffix = (match[2] || '').trim();
  const legacyHash = suffix && suffix.toLowerCase() !== 'local' ? suffix : '';
  return { version: ver, legacyHash };
}

export function simplifyVersionLabel(raw: string): string {
  return splitVersionAndLegacyHash(raw).version;
}

export function normalizeRevisionStamp(stamp: {
  revisionId: string;
  builtAtIso?: string;
  buildHash?: string;
}): AppRevisionStamp {
  const { version, legacyHash } = splitVersionAndLegacyHash(stamp.revisionId);
  const explicitHash = typeof stamp.buildHash === 'string' ? stamp.buildHash.trim() : '';
  const finalHash = explicitHash || legacyHash;
  return {
    revisionId: version,
    builtAtIso: typeof stamp.builtAtIso === 'string' ? stamp.builtAtIso.trim() : '',
    ...(finalHash ? { buildHash: finalHash } : {}),
  };
}

export function getRevisionSignature(stamp: { revisionId: string; buildHash?: string }): string {
  const norm = normalizeRevisionStamp(stamp);
  if (!norm.revisionId) return '';
  return norm.buildHash ? `${norm.revisionId}#${norm.buildHash}` : norm.revisionId;
}

/**
 * Extrait le numéro de version simplifié (`v1.7.1.7`), l'empreinte interne (`data-revision-hash`)
 * et l'horodatage (`data-built-at`) depuis `<meta name="app-build-revision">`.
 */
export function parseRevisionStampFromHtml(html: string): AppRevisionStamp | null {
  if (!html || typeof html !== 'string') return null;
  const metaMatch = /<meta[^>]*name=["']app-build-revision["'][^>]*>/i.exec(html);
  if (!metaMatch) return null;
  const tag = metaMatch[0];
  const contentMatch = /content=["']([^"']+)["']/i.exec(tag);
  const rawRevisionId = (contentMatch?.[1] || '').trim();
  if (!rawRevisionId) return null;
  const hashMatch = /data-revision-hash=["']([^"']*)["']/i.exec(tag);
  const builtAtMatch = /data-built-at=["']([^"']*)["']/i.exec(tag);
  return normalizeRevisionStamp({
    revisionId: rawRevisionId,
    buildHash: (hashMatch?.[1] || '').trim(),
    builtAtIso: (builtAtMatch?.[1] || '').trim(),
  });
}

export function readSeenRevisionRecord(storage: StorageLike | null | undefined): SeenRevisionRecord | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(STORAGE_KEY_SEEN_APP_REVISION);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SeenRevisionRecord>;
    if (!parsed || typeof parsed.revisionId !== 'string' || !parsed.revisionId.trim()) {
      return null;
    }
    const norm = normalizeRevisionStamp({
      revisionId: parsed.revisionId,
      buildHash: parsed.buildHash,
      builtAtIso: parsed.builtAtIso,
    });
    return {
      revisionId: norm.revisionId,
      builtAtIso: norm.builtAtIso,
      acknowledgedAtIso: typeof parsed.acknowledgedAtIso === 'string' ? parsed.acknowledgedAtIso : '',
      ...(norm.buildHash ? { buildHash: norm.buildHash } : {}),
    };
  } catch {
    return null;
  }
}

export function saveSeenRevisionRecord(
  storage: StorageLike | null | undefined,
  stamp: AppRevisionStamp,
  nowIso = new Date().toISOString()
): SeenRevisionRecord {
  const norm = normalizeRevisionStamp(stamp);
  const record: SeenRevisionRecord = {
    revisionId: norm.revisionId,
    builtAtIso: norm.builtAtIso,
    acknowledgedAtIso: nowIso,
    ...(norm.buildHash ? { buildHash: norm.buildHash } : {}),
  };
  if (storage && record.revisionId) {
    try {
      storage.setItem(STORAGE_KEY_SEEN_APP_REVISION, JSON.stringify(record));
    } catch {
      // Ignore quota / mode privé
    }
  }
  return record;
}

/**
 * Évalue au démarrage si la révision chargée dans le navigateur diffère de celle précédemment enregistrée.
 * - Si aucune révision n'avait encore été vue sur ce navigateur (première visite), enregistre la révision
 *   courante silencieusement (`kind: 'none'`).
 * - Si la révision courante diffère de la révision précédente sans avoir encore été acquittée, retourne
 *   `kind: 'updated_loaded'` sans écraser `localStorage` tant que l'utilisateur n'a pas fermé la modale lui-même !
 */
export function evaluateBootRevisionNotice(
  current: AppRevisionStamp,
  storage: StorageLike | null | undefined,
  nowIso = new Date().toISOString()
): RevisionNoticeStatus {
  const normCurrent = normalizeRevisionStamp(current);
  if (!normCurrent.revisionId) {
    return { kind: 'none', current: normCurrent };
  }
  const previous = readSeenRevisionRecord(storage);
  if (!previous) {
    saveSeenRevisionRecord(storage, normCurrent, nowIso);
    return { kind: 'none', current: normCurrent };
  }
  if (getRevisionSignature(previous) !== getRevisionSignature(normCurrent)) {
    return {
      kind: 'updated_loaded',
      current: normCurrent,
      previous,
    };
  }
  return { kind: 'none', current: normCurrent };
}

/**
 * Compare la révision chargée en mémoire avec la dernière révision disponible sur le serveur.
 */
export function evaluateLiveServerRevision(
  current: AppRevisionStamp,
  serverLatest: AppRevisionStamp | null,
  dismissedStaleRevisionId?: string | null
): RevisionNoticeStatus {
  const normCurrent = normalizeRevisionStamp(current);
  if (!normCurrent.revisionId || !serverLatest || !serverLatest.revisionId.trim()) {
    return { kind: 'none', current: normCurrent };
  }
  const normServer = normalizeRevisionStamp(serverLatest);
  const currentSig = getRevisionSignature(normCurrent);
  const serverSig = getRevisionSignature(normServer);
  if (serverSig !== currentSig) {
    if (dismissedStaleRevisionId) {
      const cleanDismissed = dismissedStaleRevisionId.trim();
      const dismissedAsSig = cleanDismissed.includes('#')
        ? cleanDismissed
        : getRevisionSignature({ revisionId: cleanDismissed });
      if (dismissedAsSig === serverSig || cleanDismissed === normServer.revisionId) {
        return { kind: 'none', current: normCurrent };
      }
    }
    return {
      kind: 'stale_in_browser',
      current: normCurrent,
      serverLatest: normServer,
    };
  }
  return { kind: 'none', current: normCurrent };
}

export class BrowserRevisionMonitor {
  private dismissedStaleServerRevId: string | null = null;
  private hasRunStartupCheck = false;
  private isCheckingServer = false;
  private readonly listeners = new Set<(status: RevisionNoticeStatus) => void>();

  simplifyVersionLabel(raw: string): string {
    return simplifyVersionLabel(raw);
  }

  getCurrentStampFromDOM(): AppRevisionStamp {
    if (typeof document === 'undefined') {
      return { revisionId: '', builtAtIso: '' };
    }
    const meta = document.querySelector('meta[name="app-build-revision"]');
    const rawRevisionId = (meta?.getAttribute('content') || '').trim();
    const buildHash = (meta?.getAttribute('data-revision-hash') || '').trim();
    const builtAtIso = (meta?.getAttribute('data-built-at') || '').trim();
    return normalizeRevisionStamp({ revisionId: rawRevisionId, buildHash, builtAtIso });
  }

  onNotice(listener: (status: RevisionNoticeStatus) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(status: RevisionNoticeStatus): void {
    if (status.kind === 'none') return;
    for (const listener of this.listeners) {
      try {
        listener(status);
      } catch {
        // Ignore erreurs listener
      }
    }
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      try {
        window.dispatchEvent(new CustomEvent('app-revision-notice', { detail: status }));
      } catch {
        // Ignore
      }
    }
  }

  private getSafeLocalStorage(): StorageLike | null {
    try {
      return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
    } catch {
      return null;
    }
  }

  checkOnBoot(): RevisionNoticeStatus {
    const current = this.getCurrentStampFromDOM();
    const status = evaluateBootRevisionNotice(current, this.getSafeLocalStorage());
    if (status.kind !== 'none') {
      this.emit(status);
    }
    return status;
  }

  acknowledgeLoadedRevision(): SeenRevisionRecord | null {
    const current = this.getCurrentStampFromDOM();
    if (!current.revisionId) return null;
    return saveSeenRevisionRecord(this.getSafeLocalStorage(), current);
  }

  dismissStaleServerNotice(serverRevisionOrStamp: AppRevisionStamp | string): void {
    if (!serverRevisionOrStamp) return;
    if (typeof serverRevisionOrStamp === 'string') {
      const trimmed = serverRevisionOrStamp.trim();
      if (trimmed) {
        this.dismissedStaleServerRevId = trimmed;
      }
      return;
    }
    const sig = getRevisionSignature(serverRevisionOrStamp);
    if (sig) {
      this.dismissedStaleServerRevId = sig;
    }
  }

  async fetchServerLatestRevision(): Promise<AppRevisionStamp | null> {
    if (typeof window === 'undefined' || typeof fetch !== 'function') return null;
    const proto = window.location.protocol;
    if (proto !== 'http:' && proto !== 'https:') return null;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;

    const bust = Date.now();
    // Lecture directe de l'en-tête HTML hébergé (compatible tout serveur statique / PHP / Apache / Nginx sans fichier annexe)
    try {
      const pageUrl = new URL(window.location.href);
      pageUrl.searchParams.set('_revcheck', String(bust));
      const resp = await fetch(pageUrl.toString(), {
        method: 'GET',
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (!resp.ok) return null;
      const html = await resp.text();
      return parseRevisionStampFromHtml(html);
    } catch {
      return null;
    }
  }

  async checkServerNow(options?: { manual?: boolean }): Promise<RevisionNoticeStatus> {
    const current = this.getCurrentStampFromDOM();
    if (this.isCheckingServer && !options?.manual) {
      return { kind: 'none', current };
    }
    this.isCheckingServer = true;
    try {
      const serverLatest = await this.fetchServerLatestRevision();
      const liveStatus = evaluateLiveServerRevision(
        current,
        serverLatest,
        options?.manual ? null : this.dismissedStaleServerRevId
      );
      if (liveStatus.kind === 'stale_in_browser') {
        this.emit(liveStatus);
        return liveStatus;
      }
      if (options?.manual) {
        const manualStatus: RevisionNoticeStatus = {
          kind: 'up_to_date_manual',
          current,
          checkedServer: Boolean(serverLatest),
        };
        this.emit(manualStatus);
        return manualStatus;
      }
      return { kind: 'none', current };
    } finally {
      this.isCheckingServer = false;
    }
  }

  async reloadLatestRevisionFromServer(): Promise<void> {
    if (typeof window === 'undefined') return;
    try {
      if ('caches' in window && window.caches && typeof window.caches.keys === 'function') {
        const keys = await window.caches.keys();
        await Promise.all(keys.map((k) => window.caches.delete(k).catch(() => false)));
      }
    } catch {
      // Ignore
    }
    const url = new URL(window.location.href);
    url.searchParams.set('_rev', String(Date.now()));
    window.location.replace(url.toString());
  }

  /**
   * Exécute la vérification de disponibilité d'une nouvelle version UNE SEULE FOIS au démarrage
   * de l'application (aucune vérification périodique permanente ni sur focus/visibilité).
   * Toute vérification ultérieure se fait uniquement sur demande explicite de l'utilisateur dans le menu.
   */
  private isLiveDevOrEmbeddedPreview(): boolean {
    if (typeof document === 'undefined') return false;
    const meta = document.querySelector('meta[name="app-build-revision"]');
    if ((meta?.getAttribute('data-revision-hash') || '').trim() === 'dev') {
      return true;
    }
    if (document.querySelector('script[src*="_aistudio-iframe.js"]')) {
      return true;
    }
    return false;
  }

  async checkOnceAtStartup(): Promise<RevisionNoticeStatus> {
    if (this.hasRunStartupCheck) {
      return { kind: 'none', current: this.getCurrentStampFromDOM() };
    }
    this.hasRunStartupCheck = true;
    const bootStatus = this.checkOnBoot();
    if (bootStatus.kind !== 'none') {
      return bootStatus;
    }
    if (this.isLiveDevOrEmbeddedPreview()) {
      return { kind: 'none', current: this.getCurrentStampFromDOM() };
    }
    return this.checkServerNow({ manual: false });
  }

  /**
   * Conservé uniquement par compatibilité ascendante : n'installe plus aucun timer périodique
   * ni écouteur permanent ; délègue tout au plus à l'unique vérification de démarrage si non effectuée.
   */
  startPolling(_intervalMs?: number): void {
    void this.checkOnceAtStartup();
  }

  stopPolling(): void {
    // Aucune scrutation périodique active.
  }
}

export const appRevisionMonitor = new BrowserRevisionMonitor();

if (typeof window !== 'undefined') {
  (window as unknown as { AppRevisionMonitor: BrowserRevisionMonitor }).AppRevisionMonitor =
    appRevisionMonitor;
}

export default appRevisionMonitor;
