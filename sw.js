// Gym Floor service worker (classic/non-module scope -- required for iOS
// Safari compatibility, so this file cannot `import` src/version.js).
//
// sw.js is GENERATED from this file by scripts/stamp-sw.mjs, which fills in
// the version placeholder below from src/version.js's VERSION, and the
// precache-list placeholder with a JSON array built by walking the repo.
// Edit this file, then run `npm run stamp` (or `npm test`, which runs it
// first) to regenerate sw.js. Do not hand-edit sw.js.

const VERSION = '1.4.0';
const CACHE_NAME = 'gym-floor-1.4.0';
const PRECACHE = ["./","./index.html","./manifest.webmanifest","./assets/fonts/barlow-400.woff2","./assets/fonts/barlow-500.woff2","./assets/fonts/barlow-condensed-600.woff2","./assets/fonts/barlow-condensed-700.woff2","./assets/icons/icon-192.png","./assets/icons/icon-512.png","./assets/icons/apple-touch-icon.png","./assets/icons/icon.svg","./assets/exercises.json","./src/export.js","./src/maxes.js","./src/percent.js","./src/program.js","./src/progression.js","./src/reset.js","./src/schema.js","./src/session.js","./src/setup.js","./src/store.js","./src/timer.js","./src/ui/app.css","./src/ui/app.js","./src/ui/cardio.js","./src/ui/confirm.js","./src/ui/dom.js","./src/ui/done.js","./src/ui/editweek.js","./src/ui/figure.js","./src/ui/history.js","./src/ui/home.js","./src/ui/lift.js","./src/ui/maxes.js","./src/ui/session.js","./src/ui/setup.js","./src/ui/sheet.js","./src/ui/tabs.js","./src/ui/text.js","./src/ui/tokens.css","./src/ui/wakelock.js","./src/version.js","./src/warm.js","./src/week.js"];

function cacheable(response) {
  return !!response && response.ok && response.type === 'basic';
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((name) => name.startsWith('gym-floor-') && name !== CACHE_NAME)
            .map((name) => caches.delete(name))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') {
    return;
  }

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  // Figures: cache-first. They're immutable by id (never overwritten), so
  // once cached there is no reason to re-fetch them.
  if (url.pathname.includes('/assets/fig/')) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match(request).then((cached) => {
          if (cached) {
            return cached;
          }
          return fetch(request).then((response) => {
            if (cacheable(response)) {
              cache.put(request, response.clone());
            }
            return response;
          });
        })
      )
    );
    return;
  }

  // Everything else same-origin: network-first with a cache fallback, so
  // the app opens with no signal (navigation falls back to the cached
  // index.html when there is no cached match for the exact request).
  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      fetch(request)
        .then((response) => {
          if (cacheable(response)) {
            cache.put(request, response.clone());
          }
          return response;
        })
        .catch(() =>
          cache.match(request).then((cached) => {
            if (cached) {
              return cached;
            }
            if (request.mode === 'navigate') {
              return cache.match('./index.html');
            }
            return undefined;
          })
        )
    )
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || data.type !== 'warm' || !Array.isArray(data.urls)) {
    return;
  }
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(
        data.urls.map((url) =>
          cache.match(url).then((existing) => {
            if (existing) {
              return undefined;
            }
            return cache.add(url).catch(() => {});
          })
        )
      )
    )
  );
});
