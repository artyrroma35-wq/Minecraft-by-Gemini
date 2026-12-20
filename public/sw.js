// Minecraft by Gemini — Offline-ready PWA Service Worker (v5.0.0 Rust V2.0 + MineAI v1.0)
const CACHE_NAME = 'minecraft-gemini-v5.0.0';
const MEDIA_CACHE_NAME = 'minecraft-gemini-media-v1';
const CORE_SHELL = ['/', '/manifest.webmanifest', '/robots.txt'];
const HEAVY_MEDIA_PREFIXES = ['/assets/audio/', '/assets/models/', '/assets/textures/', '/wasm/'];

function isHeavyMediaPath(pathname) {
  return HEAVY_MEDIA_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                (key.startsWith('minecraft-gemini-') || key.startsWith('minecraft-neon-')) &&
                key !== CACHE_NAME &&
                key !== MEDIA_CACHE_NAME,
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/ws')) return;

  // Stale-while-revalidate for unhashed heavy media assets (audio/models/textures/wasm)
  // so app shell version bumps do not wipe ~49 MB of media cache and updated files refresh automatically.
  if (isHeavyMediaPath(url.pathname)) {
    event.respondWith(
      caches.open(MEDIA_CACHE_NAME).then((cache) =>
        cache.match(request).then((cached) => {
          const networkFetch = fetch(request)
            .then((response) => {
              if (response.ok) {
                void cache.put(request, response.clone());
              }
              return response;
            })
            .catch(() => cached);
          return cached || networkFetch;
        }),
      ),
    );
    return;
  }

  // Cache-first for content-hashed Vite build assets under /assets/
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        });
      }),
    );
    return;
  }

  // Network-first for HTML navigations and shell files with offline cache fallback
  if (request.mode === 'navigate' || CORE_SHELL.includes(url.pathname)) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request).then((cached) => cached || caches.match('/'))),
    );
  }
});
