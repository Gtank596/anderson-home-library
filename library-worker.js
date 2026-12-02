'use strict';
// Keeps a copy of the app on the device for use without a connection.
//
// While the network answers, the page and its scripts and styles always come
// from the network, and the saved copy is refreshed as they arrive. So a new
// release reaches every device on its next visit, with no version number to
// change anywhere. The saved copy is used when the network fails, or has not
// answered within `networkWait`.
const cacheName = 'anderson-library-shell';
const home = new URL('index.html', self.registration.scope).href;
const networkWait = 3000; // milliseconds

self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      const response = await fetch(home, { cache: 'reload' });
      if (!response.ok) throw Error('Library unavailable');
      const html = await response.clone().text();
      const assets = [...html.matchAll(/(?:src|href)="([\w-]+\.(?:js|css))"/g)].map(
        (m) => new Request(new URL(m[1], home), { cache: 'reload' }),
      );
      const cache = await caches.open(cacheName);
      await cache.addAll(assets);
      await cache.put(home, response);
      // Drop saved files the app no longer lists, such as the catalog that earlier
      // releases shipped with the app.
      const listed = new Set([home, ...assets.map((asset) => asset.url)]);
      for (const saved of await cache.keys()) if (!listed.has(saved.url)) await cache.delete(saved);
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      // Earlier releases kept one cache per hand-set version (…-shelves2, …-home1).
      for (const key of await caches.keys())
        if (key.startsWith('anderson-library-shell-')) await caches.delete(key);
      await self.clients.claim();
    })(),
  ),
);

/** The network's answer, saved for later; or the saved copy when the network fails or is slow. */
async function networkFirst(event, url) {
  const cache = await caches.open(cacheName);
  const saved = await cache.match(url);
  // 'no-cache' asks the server whether its copy has changed, rather than trusting the browser's.
  const network = fetch(url, { cache: 'no-cache' }).then((response) => {
    if (response.ok) event.waitUntil(cache.put(url, response.clone()));
    // The server says the file is gone: forget the saved copy rather than bring it back.
    else if (response.status === 404) event.waitUntil(cache.delete(url));
    return response;
  });
  if (!saved) return network;
  event.waitUntil(network.catch(() => {}));
  return Promise.race([
    network
      .then((response) => (response.ok || response.status === 404 ? response : saved))
      .catch(() => saved),
    new Promise((resolve) => setTimeout(() => resolve(saved), networkWait)),
  ]);
}
self.addEventListener('fetch', (event) => {
  const req = event.request,
    url = new URL(req.url);
  if (
    req.method !== 'GET' ||
    url.origin !== self.location.origin ||
    !url.href.startsWith(self.registration.scope)
  )
    return;
  const isHome = [new URL(home).pathname, new URL(self.registration.scope).pathname].includes(
    url.pathname,
  );
  if (req.mode === 'navigate' && isHome) event.respondWith(networkFirst(event, home));
  else if (/\.(?:css|js)$/.test(url.pathname))
    event.respondWith(networkFirst(event, url.origin + url.pathname));
});
