// Gym Floor service worker (classic/non-module scope -- required for iOS
// Safari compatibility, so this file cannot `import` src/version.js).
//
// sw.js is GENERATED from this file by scripts/stamp-sw.mjs, which fills in
// the version placeholder below from src/version.js's VERSION, and the
// precache-list placeholder with a JSON array built by walking the repo.
// Edit this file, then run `npm run stamp` (or `npm test`, which runs it
// first) to regenerate sw.js. Do not hand-edit sw.js.

const VERSION = '1.5.0';
const CACHE_NAME = 'gym-floor-1.5.0';
const PRECACHE = ["./","./index.html","./manifest.webmanifest","./assets/fonts/barlow-400.woff2","./assets/fonts/barlow-500.woff2","./assets/fonts/barlow-condensed-600.woff2","./assets/fonts/barlow-condensed-700.woff2","./assets/icons/icon-192.png","./assets/icons/icon-512.png","./assets/icons/apple-touch-icon.png","./assets/icons/icon.svg","./assets/exercises.json","./src/coach/link.js","./src/coach/plan.js","./src/coach/sync.js","./src/export.js","./src/maxes.js","./src/percent.js","./src/program.js","./src/progression.js","./src/reset.js","./src/schema.js","./src/session.js","./src/setup.js","./src/store.js","./src/timer.js","./src/ui/app.css","./src/ui/app.js","./src/ui/cardio.js","./src/ui/coach.js","./src/ui/confirm.js","./src/ui/dom.js","./src/ui/done.js","./src/ui/editweek.js","./src/ui/figure-retry.js","./src/ui/figure.js","./src/ui/history.js","./src/ui/home.js","./src/ui/lift.js","./src/ui/maxes.js","./src/ui/session.js","./src/ui/setup.js","./src/ui/sheet.js","./src/ui/tabs.js","./src/ui/text.js","./src/ui/tokens.css","./src/ui/wakelock.js","./src/version.js","./src/warm.js","./src/week.js"];

// Local development only: the network wins, so an edit shows on reload
// without a version bump.
const DEV = self.location.hostname === 'localhost';

const WARM_AT_ONCE = 3;
const WARM_TIMEOUT_MS = 60000;

function cacheable(response) {
  return !!response && response.ok && response.type === 'basic';
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      // `reload` skips the browser's HTTP cache. The app is served from this
      // cache first, so a stale file picked up here would stay until the next
      // release.
      .then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' }))))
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

  // A coached client's plan and workouts (src/coach/sync.js) are never cached.
  if (url.pathname.includes('/api/')) {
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

  // The app itself: cache-first, from this version's own complete set. It was
  // network-first, which only fell back when a request failed. On weak signal
  // requests hang instead of failing, and the app never opened. A release
  // still arrives on its own: the browser checks sw.js when the app opens,
  // saves the new version alongside, and the next open uses it.
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const saved = DEV ? undefined : await cache.match(request, { ignoreSearch: true });
      if (saved) {
        return saved;
      }
      return fetch(request)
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
        );
    })
  );
});

// Saves one figure, unless it already is. Never throws: a download the signal
// drops is picked up the next time the page asks.
async function warmOne(cache, url) {
  if (await cache.match(url)) {
    return;
  }
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), WARM_TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: abort.signal });
    if (cacheable(response)) {
      await cache.put(url, response);
    }
  } catch {
    // Next time.
  } finally {
    clearTimeout(timer);
  }
}

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || data.type !== 'warm' || !Array.isArray(data.urls)) {
    return;
  }
  // A few at a time, in the order given, so a weak connection finishes some
  // figures instead of starting all of them.
  const queue = [...data.urls];
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(
        Array.from({ length: WARM_AT_ONCE }, async () => {
          while (queue.length > 0) {
            await warmOne(cache, queue.shift());
          }
        })
      )
    )
  );
});
