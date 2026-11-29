import test from 'node:test';
import assert from 'node:assert/strict';
import { on, offAll } from '../src/ui/dom.js';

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
