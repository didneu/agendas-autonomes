/* Application: Mes Agendas Autonomes | Service Worker Hors-Ligne (PWA Mode Avion) | Version: 1.8.0.8 */
const SW_APP_VERSION = '1.8.0.8';
const SW_BUILD_REVISION = 'dev';
const CACHE_PREFIX = 'mes-agendas-autonomes-pwa-';
const CACHE_NAME = `${CACHE_PREFIX}v${SW_APP_VERSION}-${SW_BUILD_REVISION}`;

const CORE_ENTRY_URLS = ['./', './index.html'];
const OPTIONAL_PRECACHE_URLS = [
  './manifest.webmanifest',
  './docs/mode-d-emploi.html',
  './pwa-192x192.png',
  './pwa-512x512.png',
  './pwa-maskable-512x512.png',
  './apple-touch-icon.png',
  './favicon.ico',
  './icon.svg',
];

function isPhpBridgeRuntimeCall(url) {
  const pathname = url.pathname || '';
  if (pathname !== '/storage_bridge.php' && !pathname.endsWith('/storage_bridge.php')) {
    return false;
  }
  const search = url.search || '';
  if (pathname.startsWith('/public/') || /[?&](?:import|raw)(?:=|&|$)/.test(search)) {
    return false;
  }
  return true;
}

function isBypassedRequest(request, url, selfOrigin) {
  if (!request || request.method !== 'GET') return true;
  if (!url || url.origin !== selfOrigin) return true;
  const pathname = url.pathname || '';
  if (isPhpBridgeRuntimeCall(url) || pathname.startsWith('/api/')) {
    return true;
  }
  return false;
}

function fetchWithTimeout(request, timeoutMs) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error('SW_NETWORK_TIMEOUT'));
      }
    }, timeoutMs);

    fetch(request)
      .then((response) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(response);
        }
      })
      .catch((err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(err);
        }
      });
  });
}

function sanitizeResponseForCache(response) {
  if (!response || !response.headers) return response;
  const vary = response.headers.get('Vary') || response.headers.get('vary') || '';
  if (!vary.includes('*')) {
    return response;
  }
  const cleanHeaders = new Headers(response.headers);
  cleanHeaders.delete('Vary');
  cleanHeaders.delete('vary');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: cleanHeaders,
  });
}

function discoverSameOriginModuleAndAssetUrls(sourceText, contentType, baseUrl, selfOrigin) {
  if (!sourceText || typeof sourceText !== 'string') return [];
  const found = [];
  const ct = String(contentType || '').toLowerCase();

  const pushCandidate = (rawSpec) => {
    if (!rawSpec || typeof rawSpec !== 'string') return;
    const trimmed = rawSpec.trim();
    if (
      !trimmed ||
      trimmed.startsWith('data:') ||
      trimmed.startsWith('blob:') ||
      trimmed.startsWith('mailto:') ||
      trimmed.startsWith('javascript:') ||
      trimmed.startsWith('#')
    ) {
      return;
    }
    try {
      const resolved = new URL(trimmed, baseUrl);
      if (resolved.origin !== selfOrigin) return;
      if (isPhpBridgeRuntimeCall(resolved) || resolved.pathname.startsWith('/api/')) {
        return;
      }
      resolved.hash = '';
      found.push(resolved.href);
    } catch {
      // Ignorer les URL malformées
    }
  };

  if (ct.includes('text/html')) {
    const attrRe = /\b(?:src|href)\s*=\s*["']([^"'#]+)["']/gi;
    let m;
    while ((m = attrRe.exec(sourceText)) !== null) {
      pushCandidate(m[1].replace(/&amp;/gi, '&'));
    }
  } else if (ct.includes('javascript') || ct.includes('ecmascript')) {
    const esmRe =
      /(?:from\s+|import\s*\(\s*|import\s+)["']((?:\.\.?\/|\/(?:src|public|@vite|@fs|@id|node_modules|assets|firebase-applet-config\.json|index\.html\?html-proxy))[^"'\s]*)["']/g;
    let m;
    while ((m = esmRe.exec(sourceText)) !== null) {
      pushCandidate(m[1]);
    }
  }

  return found;
}

async function warmUrlGraphIntoCache(cache, seedUrls, selfOrigin, maxEntries) {
  const limit = typeof maxEntries === 'number' && maxEntries > 0 ? maxEntries : 600;
  const visited = new Set();
  const queue = [];

  for (const raw of seedUrls) {
    if (!raw || typeof raw !== 'string') continue;
    try {
      const parsed = new URL(raw, selfOrigin);
      if (parsed.origin !== selfOrigin) continue;
      if (isPhpBridgeRuntimeCall(parsed) || parsed.pathname.startsWith('/api/')) {
        continue;
      }
      parsed.hash = '';
      if (!visited.has(parsed.href)) {
        visited.add(parsed.href);
        queue.push(parsed.href);
      }
    } catch {
      // Ignorer
    }
  }

  let cursor = 0;
  const CONCURRENCY = 12;
  while (cursor < queue.length && cursor < limit) {
    const batch = queue.slice(cursor, Math.min(cursor + CONCURRENCY, limit));
    cursor += batch.length;

    await Promise.allSettled(
      batch.map(async (targetHref) => {
        let resp = await cache.match(targetHref, { ignoreVary: true });
        if (!resp) {
          const netResp = await fetch(targetHref);
          if (!netResp || !netResp.ok) return;
          resp = sanitizeResponseForCache(netResp);
          await cache.put(targetHref, resp.clone());
        }

        const ct = (resp.headers && resp.headers.get('content-type')) || '';
        if (
          visited.size < limit &&
          (ct.includes('text/html') || ct.includes('javascript') || ct.includes('ecmascript'))
        ) {
          const text = await resp.clone().text();
          const children = discoverSameOriginModuleAndAssetUrls(text, ct, targetHref, selfOrigin);
          for (const childHref of children) {
            if (visited.size >= limit) break;
            if (!visited.has(childHref)) {
              visited.add(childHref);
              queue.push(childHref);
            }
          }
        }
      })
    );
  }
}

async function matchAppShellFallback(cache, urlHref, selfOrigin) {
  const rootHref = new URL('./', selfOrigin).href;
  const indexHref = new URL('./index.html', selfOrigin).href;
  return (
    (await cache.match(urlHref, { ignoreVary: true })) ||
    (await cache.match(indexHref, { ignoreVary: true })) ||
    (await cache.match(rootHref, { ignoreVary: true })) ||
    (await cache.match('./index.html', { ignoreVary: true })) ||
    (await cache.match('./', { ignoreVary: true }))
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const discoveredSeeds = [];
      for (const entryUrl of CORE_ENTRY_URLS) {
        const absEntryHref = new URL(entryUrl, self.location.href).href;
        try {
          const freshResp = await fetch(absEntryHref, { cache: 'reload' });
          if (freshResp && freshResp.ok) {
            const safeResp = sanitizeResponseForCache(freshResp);
            await cache.put(absEntryHref, safeResp.clone());
            const ct = (safeResp.headers && safeResp.headers.get('content-type')) || 'text/html';
            const htmlText = await safeResp.clone().text();
            const subUrls = discoverSameOriginModuleAndAssetUrls(
              htmlText,
              ct,
              absEntryHref,
              self.location.origin
            );
            for (const u of subUrls) discoveredSeeds.push(u);
          }
        } catch {
          try {
            await cache.add(absEntryHref);
          } catch {
            // Ignoré si hors-ligne lors d'une réinstallation
          }
        }
      }
      await Promise.allSettled(
        OPTIONAL_PRECACHE_URLS.map(async (assetUrl) => {
          const absAssetHref = new URL(assetUrl, self.location.href).href;
          const resp = await fetch(absAssetHref, { cache: 'reload' });
          if (resp && resp.ok) {
            await cache.put(absAssetHref, sanitizeResponseForCache(resp));
          }
        })
      );
      if (discoveredSeeds.length > 0) {
        await warmUrlGraphIntoCache(cache, discoveredSeeds, self.location.origin, 600);
      }
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((oldKey) => caches.delete(oldKey))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  const data = event && event.data ? event.data : null;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'SKIP_WAITING') {
    void self.skipWaiting();
    return;
  }

  if (data.type === 'WARM_OFFLINE_CACHE' && Array.isArray(data.urls)) {
    const urls = data.urls.filter((u) => typeof u === 'string' && u.length > 0).slice(0, 1000);
    event.waitUntil(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        await warmUrlGraphIntoCache(cache, urls, self.location.origin, 600);
        if (event.source && typeof event.source.postMessage === 'function') {
          event.source.postMessage({
            type: 'OFFLINE_CACHE_READY',
            cacheName: CACHE_NAME,
            version: SW_APP_VERSION,
          });
        }
      })()
    );
  }
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (isBypassedRequest(request, url, self.location.origin)) {
    return;
  }

  url.hash = '';
  const cacheKeyHref = url.href;
  const isDocHtml =
    url.pathname.includes('/docs/') && url.pathname.toLowerCase().endsWith('.html');

  if (isDocHtml) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const cachedDoc = await cache.match(cacheKeyHref, { ignoreVary: true });
        if (cachedDoc) {
          return cachedDoc;
        }
        const netResp = await fetch(request);
        if (netResp && netResp.ok) {
          const safeResp = sanitizeResponseForCache(netResp);
          await cache.put(cacheKeyHref, safeResp.clone());
          return safeResp;
        }
        return netResp;
      })()
    );
    return;
  }

  const isNavigation =
    request.mode === 'navigate' || request.destination === 'document';

  if (isNavigation) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const browserExplicitlyOffline =
          typeof self.navigator !== 'undefined' && self.navigator.onLine === false;

        if (!browserExplicitlyOffline) {
          try {
            const netResp = await fetchWithTimeout(request, 4000);
            if (netResp && netResp.ok) {
              const safeResp = sanitizeResponseForCache(netResp);
              const rootHref = new URL('./', self.location.href).href;
              const indexHref = new URL('./index.html', self.location.href).href;
              void cache.put(cacheKeyHref, safeResp.clone());
              void cache.put(indexHref, safeResp.clone());
              void cache.put(rootHref, safeResp.clone());
              return safeResp;
            }
          } catch {
            // Bascule immédiate sur le cache local (mode avion ou coupure réseau)
          }
        }

        const cachedShell = await matchAppShellFallback(cache, cacheKeyHref, self.location.href);
        if (cachedShell) {
          return cachedShell;
        }
        return fetch(request);
      })()
    );
    return;
  }

  // Ressources statiques et modules JS/CSS de même origine :
  // - Mode avion explicite ou assets buildés hachés : Cache-First indexé par URL canonique (ignoreVary)
  // - Modules dev non hachés (/src/, /@) en ligne : Network-First avec repli cache
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(cacheKeyHref, { ignoreVary: true });
      const browserExplicitlyOffline =
        typeof self.navigator !== 'undefined' && self.navigator.onLine === false;
      const isUnhashedDevAsset =
        url.pathname.startsWith('/src/') || url.pathname.startsWith('/@');

      if (!browserExplicitlyOffline && isUnhashedDevAsset) {
        try {
          const fresh = await fetch(request);
          if (fresh && fresh.ok) {
            const safeFresh = sanitizeResponseForCache(fresh);
            void cache.put(cacheKeyHref, safeFresh.clone());
            return safeFresh;
          }
        } catch {
          // Repli sur le cache local si le réseau échoue
        }
      }

      if (cached) {
        if (!browserExplicitlyOffline) {
          void fetch(request)
            .then((fresh) => {
              if (fresh && fresh.ok) {
                return cache.put(cacheKeyHref, sanitizeResponseForCache(fresh));
              }
              return undefined;
            })
            .catch(() => {});
        }
        return cached;
      }

      const fresh = await fetch(request);
      if (fresh && fresh.ok) {
        const safeFresh = sanitizeResponseForCache(fresh);
        await cache.put(cacheKeyHref, safeFresh.clone());
        return safeFresh;
      }
      return fresh;
    })()
  );
});
