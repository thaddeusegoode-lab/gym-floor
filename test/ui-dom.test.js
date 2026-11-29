import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { on, offAll, announce } from '../src/ui/dom.js';

// Fake root: records every add/removeEventListener call so we can assert
// `on()` registers exactly one listener per call and `offAll()` removes
// every listener it registered, using the same function reference.
function fakeRoot() {
  const adds = [];
  const removes = [];
  const root = {
    addEventListener(ev, fn) {
      adds.push([ev, fn]);
    },
    removeEventListener(ev, fn) {
      removes.push([ev, fn]);
    },
  };
  return { root, adds, removes };
}

test('offAll removes every listener on() registered, by the same reference', () => {
  const { root, adds, removes } = fakeRoot();

  on(root, '[data-a]', 'click', () => {});
  on(root, '[data-b]', 'change', () => {});

  assert.equal(adds.length, 2);
  assert.equal(removes.length, 0);

  offAll(root);

  assert.deepEqual(removes, adds);
  assert.deepEqual(root.__listeners, []);
});

test('on() after offAll() registers a fresh listener', () => {
  const { root, adds } = fakeRoot();

  on(root, '[data-a]', 'click', () => {});
  offAll(root);
  on(root, '[data-c]', 'click', () => {});

  assert.equal(adds.length, 2);
  assert.equal(root.__listeners.length, 1);
  assert.deepEqual(root.__listeners[0], adds[1]);
});

// ---------------------------------------------------------------------------
// announce(): the app's one polite live region. It lives outside #app so a
// re-render cannot destroy an announcement -- which for "Rest over" is the
// very tick that triggers it.
// ---------------------------------------------------------------------------

test('announce: writes into #live-region on a later task, after clearing it', async () => {
  const region = { textContent: 'stale' };
  const originalDocument = globalThis.document;
  globalThis.document = { getElementById: (id) => (id === 'live-region' ? region : null) };

  try {
    announce('Rest over');
    assert.equal(region.textContent, '', 'cleared first, so a repeat still reads as a change');
    await new Promise((resolve) => setTimeout(resolve, 80));
    assert.equal(region.textContent, 'Rest over');
  } finally {
    globalThis.document = originalDocument;
  }
});

test('announce: with no region (or no document) it is a no-op, not a throw', () => {
  const originalDocument = globalThis.document;
  globalThis.document = { getElementById: () => null };
  try {
    assert.doesNotThrow(() => announce('Rest over'));
  } finally {
    globalThis.document = originalDocument;
  }
});

test('index.html carries the live region announce() writes to', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /id="live-region"[^>]*aria-live="polite"/);
  assert.ok(html.indexOf('id="live-region"') > html.indexOf('<div id="app">'), 'outside #app');
});
