const CACHE_NAME = 'medical-assistant-shell-v3';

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
    `${base}apple-touch-icon.png`,
    `${base}favicon-32.png`,
    `${base}favicon-64.png`,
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

  // Skip all non-GET requests (POST, PUT, DELETE, etc.)
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Skip cross-origin requests (e.g. backend Render URLs) and non-HTTP(S) schemes
  if (url.origin !== self.location.origin || (url.protocol !== 'http:' && url.protocol !== 'https:')) {
    return;
  }

  const base = getScopePath();
  const { pathname } = url;

  // Skip all API routes (/api/, /chat, /analyze, /healthz) so they go straight to the network
  const apiPrefixes = [
    '/api',
    '/chat',
    '/analyze',
    '/healthz',
    `${base}api`,
    `${base}chat`,
    `${base}analyze`,
    `${base}healthz`,
  ];
  if (apiPrefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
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
