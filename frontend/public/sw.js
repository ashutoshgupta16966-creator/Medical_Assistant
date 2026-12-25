const CACHE_NAME = 'medical-assistant-shell-v1';

function getScopePath() {
  try {
    const scopeUrl = new URL(self.registration.scope);
    return scopeUrl.pathname.endsWith('/') ? scopeUrl.pathname : `${scopeUrl.pathname}/`;
  } catch {
    return '/';
  }
}

self.addEventListener('install', (event) => {
  const base = getScopePath();
  const shellAssets = [
    base,
    `${base}index.html`,
    `${base}manifest.json`,
    `${base}icon-192.png`,
    `${base}icon-512.png`,
  ];

  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(shellAssets))
      .catch(() => undefined),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const base = getScopePath();

  // Never cache or intercept /api requests (or cross-origin API calls)
  if (
    url.origin !== self.location.origin ||
    url.pathname === '/api' ||
    url.pathname.startsWith('/api/') ||
    url.pathname === `${base}api` ||
    url.pathname.startsWith(`${base}api/`)
  ) {
    return;
  }

  // Network-first for document navigations, falling back to cached app shell
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match(`${base}index.html`)),
    );
    return;
  }

  // Minimal cache-first only for pre-cached shell files
  event.respondWith(
    caches.match(request).then((cached) => cached || fetch(request)),
  );
});
