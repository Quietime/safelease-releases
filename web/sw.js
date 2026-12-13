// CacheStorage is shared by all the sites hosted on the same origin.
const SCOPE = self.registration.scope;
const PREFIX = `safelease-shell:${SCOPE}:`;
const CACHE = PREFIX + 'v1';
const INDEX = new URL('index.html', SCOPE).href;
const SHELL = new Set([
  './', 'index.html', 'styles.css', 'app.js', 'core.js', 'icon.svg',
  'icon-192.png', 'icon-512.png', 'manifest.webmanifest',
].map(path => new URL(path, SCOPE).href));

self.addEventListener('install', event => {
  const files = [...SHELL].map(url => new Request(url, {cache: 'reload'}));
  event.waitUntil(caches.open(CACHE)
    .then(cache => cache.addAll(files))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys
      .filter(key => key === 'safelease-v1.3.0' || (key.startsWith(PREFIX) && key !== CACHE))
      .map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});

async function offline(url) {
  try {
    const cache = await caches.open(CACHE);
    return (await cache.match(url)) || Response.error();
  } catch {
    return Response.error();
  }
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('range') || request.headers.has('authorization')) return;

  const url = new URL(request.url);
  const page = request.mode === 'navigate' && [SCOPE, INDEX].includes(url.origin + url.pathname);
  if (!page && !SHELL.has(url.href)) return;

  const network = fetch(request);
  // Keep a clean offline copy. Never persist a query string or a redirect target.
  if (SHELL.has(url.href)) {
    event.waitUntil(network.then(response => {
      if (response.status !== 200 || response.redirected ||
          /\b(no-store|private)\b/i.test(response.headers.get('cache-control') || '')) return;
      const copy = response.clone();
      return caches.open(CACHE).then(cache => cache.put(url.href, copy));
    }).catch(() => {
      // Network or quota errors must not prevent navigation.
    }));
  }
  const fallback = () => offline(page && !SHELL.has(url.href) ? INDEX : url.href);
  event.respondWith(network.catch(fallback));
});
