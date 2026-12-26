// Sing Mic: keeps a copy of the app on the device, so it opens and works without internet.
// build-locked.sh replaces 3edfee7f595c on every build, so phones and tablets pick up the new files after an update.
const CACHE = 'sing-mic-3edfee7f595c';
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

// Only this app's own old copies are removed: other apps on the same site keep theirs.
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('sing-mic-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;      // YouTube and anything else goes straight to the network
  const home = new URL('./', self.location).pathname;      // only the app page itself may become the saved copy, not some other file opened in a tab
  if (req.mode === 'navigate' && (url.pathname === home || url.pathname === home + 'index.html')) {
    // The page itself: ask the network first, so an update shows on the very next open.
    // With no internet (or a very slow one) the saved copy opens instead.
    e.respondWith(caches.open(CACHE).then(async (c) => {
      const cached = await c.match('./index.html');
      const net = fetch(req.url, { cache: 'no-cache' })
        .then(async (res) => {
          if (!res.ok) return null;
          if (res.redirected) return Response.redirect(res.url);
          try { await Promise.all([c.put('./index.html', res.clone()), c.put('./', res.clone())]); } catch (e) {}      // no room left on the device: the new page is shown all the same
          return res;
        })
        .catch(() => null);
      if (!cached) return (await net) || Response.error();
      const first = await Promise.race([net, new Promise((r) => setTimeout(() => r(null), 3000))]);
      if (first) return first;
      e.waitUntil(net);
      return cached;
    }));
    return;
  }
  // Icons and the rest: answer from the saved copy straight away and refresh it in the background.
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const cached = await c.match(req, { ignoreSearch: true });
    const fresh = fetch(req)
      .then((res) => { if (res.ok) c.put(req, res.clone()).catch(() => {}); return res; })
      .catch(() => null);
    if (cached) { e.waitUntil(fresh); return cached; }
    return (await fresh) || Response.error();
  }));
});
