/* App shell only. Market, credentials, ledger, version.json and cross-origin requests are never cached. */
const namePrefix = 'option-bot-static-' + self.registration.scope + '-';
const version = namePrefix + '67b84577fedfff90';
const pages = /*__PRECACHE__*/ [];
const allowed = new Set(pages.map(file => new URL(file, self.registration.scope).href));
const versionUrl = new URL('version.json', self.registration.scope).href;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(version).then(c => c.addAll([...allowed])));
});

self.addEventListener('message', e => {
  if (e.data === 'ACTIVATE_CONFIRMED' || e.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith(namePrefix) && key !== version) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', e => {
  const r = e.request;
  if (
    r.method !== 'GET' ||
    !r.url.startsWith(self.registration.scope) ||
    r.headers.has('x-sync-token') ||
    r.headers.has('authorization')
  ) {
    return;
  }
  const file = new URL(r.url);
  file.search = '';
  file.hash = '';
  if (file.href === versionUrl) return;
  if (!allowed.has(file.href) && r.mode !== 'navigate') return;

  e.respondWith(
    (async () => {
      const cache = await caches.open(version);
      try {
        const response = await fetch(r);
        if (!response.ok) throw new Error('Unavailable');
        if (allowed.has(file.href)) await cache.put(file.href, response.clone());
        return response;
      } catch {
        const candidates = [file.href, file.href.replace(/\/$/, '') + '.html', file.href + 'index.html'];
        if (r.mode === 'navigate') candidates.push(new URL('index.html', self.registration.scope).href);
        for (const key of candidates) {
          const cached = await cache.match(key);
          if (cached) return cached;
        }
        return Response.error();
      }
    })(),
  );
});
