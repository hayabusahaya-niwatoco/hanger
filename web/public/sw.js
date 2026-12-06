/*
 * HANGER Safe App-Shell Service Worker (Step 4)
 *
 * - Caches only same-origin static app shell assets.
 * - Uses Network-First for HTML / navigation requests so updates roll out cleanly.
 * - Uses Stale-While-Revalidate for same-origin static assets (JS/CSS/icons/manifest).
 * - STRICTLY NEVER intercepts or caches external APIs (GAS /exec, Open-Meteo, Drive)
 *   or any non-GET requests.
 */

const CACHE_NAME = 'hanger-shell-v1';

const PRECACHE_PATHS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];

const BLOCKED_HOSTS = [
  'script.google.com',
  'script.googleusercontent.com',
  'api.open-meteo.com',
  'open-meteo.com',
];

function isExplicitlyExcludedUrl(url) {
  const host = url.hostname.toLowerCase();
  if (
    BLOCKED_HOSTS.some(
      (blocked) => host === blocked || host.endsWith('.' + blocked)
    )
  ) {
    return true;
  }
  if (url.pathname.endsWith('/exec') || url.pathname.includes('/macros/s/')) {
    return true;
  }
  return false;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_PATHS))
      .catch(() => undefined)
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('hanger-shell-') && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Never intercept non-GET requests (GAS Web API writes/queries use POST)
  if (request.method !== 'GET') {
    return;
  }

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Strictly ignore cross-origin requests and external APIs (GAS /exec, Open-Meteo, Drive, etc.)
  if (url.origin !== self.location.origin) {
    return;
  }

  if (isExplicitlyExcludedUrl(url)) {
    return;
  }

  const acceptHeader = request.headers.get('accept') || '';
  const isNavigationOrHtml =
    request.mode === 'navigate' || acceptHeader.includes('text/html');

  // Network-First for HTML / navigation requests
  if (isNavigationOrHtml) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches
              .open(CACHE_NAME)
              .then((cache) => cache.put(request, copy))
              .catch(() => undefined);
          }
          return response;
        })
        .catch(() =>
          caches.match(request).then((cached) => {
            if (cached) return cached;
            return caches.match('./index.html').then((fallback) => {
              if (fallback) return fallback;
              return new Response('Offline', {
                status: 503,
                statusText: 'Service Unavailable',
                headers: { 'Content-Type': 'text/plain; charset=utf-8' },
              });
            });
          })
        )
    );
    return;
  }

  // Stale-While-Revalidate for same-origin static assets (JS, CSS, SVG, PNG, manifest)
  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches
              .open(CACHE_NAME)
              .then((cache) => cache.put(request, copy))
              .catch(() => undefined);
          }
          return response;
        })
        .catch(() => cached);

      return cached || networkFetch;
    })
  );
});
