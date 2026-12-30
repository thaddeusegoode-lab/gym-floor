// Behaviour of the generated service worker and the figure retry, on the
// connection a gym actually has: connected, and nothing answering.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

import { VERSION } from '../src/version.js';
import { defaultState } from '../src/schema.js';
import { warmUrls } from '../src/warm.js';
import { figureImgHtml } from '../src/ui/figure.js';
import { retryFigure } from '../src/ui/figure-retry.js';

const CACHE = `gym-floor-${VERSION}`;
const HANG = () => new Promise(() => {});

function worker({ hostname = 'gym.example', fetch = HANG, cached = {} } = {}) {
  const origin = `https://${hostname}`;
  const abs = (r) => new URL(typeof r === 'string' ? r : r.url, `${origin}/app/`).href;
  const stores = new Map([[CACHE, new Map(Object.entries(cached).map(([k, v]) => [abs(k), v]))]]);
  const open = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const m = stores.get(name);
    return {
      match: async (r, o = {}) => {
        const key = o.ignoreSearch ? abs(r).split('?')[0] : abs(r);
        return m.get(key);
      },
      put: async (r, v) => void m.set(abs(r), v),
      addAll: async (list) => {
        for (const r of list) m.set(abs(r), r);
      },
    };
  };
  const on = {};
  class Request {
    constructor(url, init = {}) {
      this.url = abs(url);
      this.cache = init.cache;
    }
  }
  const self = {
    location: { origin, hostname },
    addEventListener: (type, fn) => (on[type] = fn),
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  };
  vm.runInNewContext(readFileSync(new URL('../sw.js', import.meta.url), 'utf8'), {
    self, URL, Request, AbortController, setTimeout, clearTimeout, fetch,
    caches: { open: async (n) => open(n), keys: async () => [...stores.keys()], delete: async (n) => stores.delete(n) },
  });
  const run = (type, event) => {
    let result;
    on[type]({ ...event, waitUntil: (p) => (result = p), respondWith: (p) => (result = p) });
    return result;
  };
  return { run, store: () => stores.get(CACHE), get: (url, mode = 'cors') => run('fetch', { request: { url: abs(url), method: 'GET', mode } }) };
}

const soon = (p) => Promise.race([p, new Promise((r) => setTimeout(() => r('hung'), 200))]);
const good = (body) => ({ ok: true, type: 'basic', body, clone: () => ({ body }) });

test('sw: a connection that never answers still opens the app from its own cache', async () => {
  const sw = worker({ cached: { './': 'page', './src/ui/app.js': 'app' } });
  assert.equal(await soon(sw.get('./', 'navigate')), 'page');
  assert.equal(await soon(sw.get('./?source=home', 'navigate')), 'page');
  assert.equal(await soon(sw.get('./src/ui/app.js')), 'app');
});

test('sw: a file that is not cached still comes from the network', async () => {
  const sw = worker({ fetch: async () => good('fresh') });
  assert.equal((await soon(sw.get('./new.txt'))).body, 'fresh');
});

test('sw: on localhost the network wins, so local edits show without a version bump', async () => {
  const sw = worker({ hostname: 'localhost', cached: { './src/ui/app.js': 'old' }, fetch: async () => good('edited') });
  assert.equal((await soon(sw.get('./src/ui/app.js'))).body, 'edited');
});

test('sw: install bypasses the HTTP cache, so a release never pins stale files', async () => {
  const sw = worker();
  await sw.run('install', {});
  const saved = [...sw.store().values()];
  assert.ok(saved.length > 10);
  assert.ok(saved.every((r) => r.cache === 'reload'));
});

test('sw: warming survives a failed file, limits parallel downloads, and fills the gap next time', async () => {
  let down = true;
  let live = 0;
  let peak = 0;
  const sw = worker({
    fetch: async (url) => {
      peak = Math.max(peak, ++live);
      await new Promise((r) => setTimeout(r, 2));
      live--;
      if (down && url.includes('/3.webp')) throw new Error('dropped');
      return good(url);
    },
  });
  const urls = Array.from({ length: 12 }, (_, i) => `./assets/fig/${i}.webp`);
  await sw.run('message', { data: { type: 'warm', urls } });
  assert.equal(sw.store().size, 11);
  assert.ok(peak <= 3, `expected at most 3 at once, saw ${peak}`);
  down = false;
  await sw.run('message', { data: { type: 'warm', urls } });
  assert.equal(sw.store().size, 12);
});

test('warmUrls: every still comes before any animation', () => {
  const urls = warmUrls(defaultState(new Date(2026, 10, 27)));
  const firstMoving = urls.findIndex((u) => !u.endsWith('-still.webp'));
  assert.ok(firstMoving > 0);
  assert.ok(urls.slice(firstMoving).every((u) => !u.endsWith('-still.webp')));
});

test('figureImgHtml: the still sits behind the animation while it loads', () => {
  assert.match(figureImgHtml('0027', 'Row'), /<img[^>]*style="background-image:url\(\.\/assets\/fig\/0027-still\.webp\)"/);
});

test('retryFigure: shows the still, keeps trying, then restores the animation', () => {
  const img = { src: './assets/fig/0027.webp', isConnected: true, getAttribute: () => img.src };
  const waits = [];
  let next;
  let up = false;
  const load = (url, ok, fail) => (up ? ok() : fail());
  const later = (fn, ms) => { waits.push(ms); next = fn; };
  retryFigure(img, { load, later });
  assert.equal(img.src, './assets/fig/0027-still.webp');
  retryFigure(img, { load, later }); // the still failing too must not start a second loop
  assert.equal(waits.length, 1);
  for (let i = 0; i < 6; i++) next();
  assert.deepEqual(waits, [1000, 2000, 4000, 8000, 15000, 15000, 15000]);
  up = true;
  next();
  assert.equal(img.src, './assets/fig/0027.webp');
});

test('retryFigure: stops once the figure has left the screen', () => {
  const img = { src: './assets/fig/0027.webp', isConnected: true, getAttribute: () => img.src };
  let next;
  let loads = 0;
  retryFigure(img, { load: () => loads++, later: (fn) => (next = fn) });
  img.isConnected = false;
  next();
  assert.equal(loads, 0);
});
