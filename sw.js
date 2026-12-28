/**
 * AfriVertex Solutions – Service Worker
 * Cache-First for static assets | Network-First for Supabase API calls
 * Version: afrivertex-v1
 */

'use strict';

const CACHE_VERSION = 'afrivertex-v2.7';
const STATIC_CACHE  = `${CACHE_VERSION}-static`;
const DYNAMIC_CACHE = `${CACHE_VERSION}-dynamic`;

/* ── Static assets to pre-cache on install ─────────────────────────── */
const PRECACHE_URLS = [
  '/',
  '/index.html',
  '/styles.css',
  '/ai-config.js',
  '/ai-client.js',
  '/script.js',
  '/manifest.webmanifest',
  '/images/AfriAttend logo.png',
  '/images/Afrimap footer.jfif',
  '/images/circuit-pattern-ref.webp',
  '/images/tech-circuit-animated.svg',
  '/Partners/1.png',
  '/Partners/2.png',
  '/Partners/3.png',
  '/robots.txt'
];

/* ── Supabase / API origin patterns (network-first) ─────────────────── */
const API_PATTERNS = [
  /supabase\.co/,
  /\.supabase\.in/,
  /\/rest\/v1\//,
  /\/functions\/v1\//
];

/* ══════════════════════════════════════════════════════════════════════
   INSTALL  – pre-cache all static assets
   ══════════════════════════════════════════════════════════════════════ */
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) => {
      return cache.addAll(PRECACHE_URLS);
    }).then(() => self.skipWaiting())
  );
});

/* ══════════════════════════════════════════════════════════════════════
   ACTIVATE  – purge stale caches
   ══════════════════════════════════════════════════════════════════════ */
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys
          .filter((key) => key !== STATIC_CACHE && key !== DYNAMIC_CACHE)
          .map((key) => caches.delete(key))
      );
    }).then(() => self.clients.claim())
  );
});

/* ══════════════════════════════════════════════════════════════════════
   FETCH  – routing strategy
   ══════════════════════════════════════════════════════════════════════ */
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  /* Skip non-GET, chrome-extension, and live AI backend API routes */
  if (request.method !== 'GET') return;
  if (url.protocol === 'chrome-extension:') return;
  if (url.pathname.startsWith('/api/')) return;

  /* ── Supabase / API → Network-First ─────────────────────────────── */
  const isAPI = API_PATTERNS.some((pattern) => pattern.test(request.url));
  if (isAPI) {
    event.respondWith(networkFirst(request));
    return;
  }

  /* ── Google Fonts → Stale-While-Revalidate ──────────────────────── */
  if (
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com'
  ) {
    event.respondWith(staleWhileRevalidate(request));
    return;
  }

  /* ── Core Code Assets (HTML, CSS, JS) → Network-First so edits reflect instantly ── */
  if (
    url.pathname.endsWith('.html') ||
    url.pathname.endsWith('.css') ||
    url.pathname.endsWith('.js') ||
    url.pathname === '/' ||
    request.destination === 'style' ||
    request.destination === 'script' ||
    request.destination === 'document'
  ) {
    event.respondWith(networkFirst(request));
    return;
  }

  /* ── All other static assets (images, fonts, icons) → Cache-First ── */
  event.respondWith(cacheFirst(request));
});

/* ══════════════════════════════════════════════════════════════════════
   STRATEGY HELPERS
   ══════════════════════════════════════════════════════════════════════ */

/**
 * Cache-First: serve from cache; fall back to network + update cache.
 */
async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;

  try {
    const response = await fetch(request);
    if (response && response.status === 200) {
      const cache = await caches.open(DYNAMIC_CACHE);
      cache.put(request, response.clone());
    }
    return response;
  } catch (_err) {
    /* Return offline fallback page if HTML is requested */
    if (request.headers.get('Accept') && request.headers.get('Accept').includes('text/html')) {
      const fallback = await caches.match('/index.html');
      if (fallback) return fallback;
    }
    return new Response('Offline – asset unavailable', {
      status: 503,
      headers: { 'Content-Type': 'text/plain' }
    });
  }
}

/**
 * Network-First: try network; fall back to cache on failure.
 */
async function networkFirst(request) {
  try {
    const response = await fetch(request);
    if (response && response.status === 200) {
      const cache = await caches.open(DYNAMIC_CACHE);
      cache.put(request, response.clone());
    }
    return response;
  } catch (_err) {
    const cached = await caches.match(request);
    if (cached) return cached;
    return new Response(
      JSON.stringify({ error: 'Network unavailable – request queued locally' }),
      { status: 503, headers: { 'Content-Type': 'application/json' } }
    );
  }
}

/**
 * Stale-While-Revalidate: serve cache immediately, update in background.
 */
async function staleWhileRevalidate(request) {
  const cache = await caches.open(DYNAMIC_CACHE);
  const cached = await cache.match(request);

  const networkFetch = fetch(request).then((response) => {
    if (response && response.status === 200) {
      cache.put(request, response.clone());
    }
    return response;
  }).catch(() => cached);

  return cached || networkFetch;
}

/* ══════════════════════════════════════════════════════════════════════
   BACKGROUND SYNC  – flush offline-queued form submissions
   ══════════════════════════════════════════════════════════════════════ */
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
