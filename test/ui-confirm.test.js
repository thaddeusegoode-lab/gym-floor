import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderTwoTap, twoTapAction, bindTwoTap, isArmed } from '../src/ui/confirm.js';
import { createStore } from '../src/store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ---------------------------------------------------------------------------
// renderTwoTap
// ---------------------------------------------------------------------------

test('renderTwoTap: reads the plain label when not armed', () => {
  const html = renderTwoTap({
    id: 'reset-week',
    label: 'Reset week',
    confirmLabel: 'Tap again to reset the week',
    armed: false,
  });
  assert.match(html, /<button type="button" class="two-tap" data-twotap="reset-week">Reset week<\/button>/);
});

test('renderTwoTap: reads the confirm label and carries the armed class once armed', () => {
  const html = renderTwoTap({
    id: 'reset-week',
    label: 'Reset week',
    confirmLabel: 'Tap again to reset the week',
    armed: true,
  });
  assert.match(
    html,
    /<button type="button" class="two-tap armed" data-twotap="reset-week">Tap again to reset the week<\/button>/
  );
});

test('renderTwoTap: tone "danger" adds the danger class; default tone does not', () => {
  const danger = renderTwoTap({ id: 'clear-history', label: 'Clear history', confirmLabel: '...', armed: false, tone: 'danger' });
  assert.match(danger, /class="two-tap danger"/);

  const quiet = renderTwoTap({ id: 'reset-week', label: 'Reset week', confirmLabel: '...', armed: false });
  assert.doesNotMatch(quiet, /danger/);
});

// ---------------------------------------------------------------------------
// twoTapAction: the pure transition behind one tap
// ---------------------------------------------------------------------------

const NOW = Date.UTC(2026, 10, 27, 12, 0, 0);

test('twoTapAction: a first tap arms, fires nothing', () => {
  const state = { ui: {} };
  const { state: next, fired } = twoTapAction(state, 'reset-week', NOW, {});

  assert.equal(fired, false);
  assert.deepEqual(next.ui.twotap, { id: 'reset-week', at: NOW });
});

test('twoTapAction: a second tap on the same id within 4s fires the handler and clears the arm', () => {
  let state = { ui: { twotap: { id: 'reset-week', at: NOW } } };
  const handlers = {
    'reset-week': (s) => ({ ...s, weekReset: true }),
  };

  const { state: next, fired } = twoTapAction(state, 'reset-week', NOW + 3000, handlers);

  assert.equal(fired, true);
  assert.equal(next.weekReset, true);
  assert.equal(next.ui.twotap, null);
});

test('twoTapAction: a second tap after 4.5s re-arms instead of firing', () => {
  let state = { ui: { twotap: { id: 'reset-week', at: NOW } } };
  const handlers = {
    'reset-week': (s) => ({ ...s, weekReset: true }),
  };

  const { state: next, fired } = twoTapAction(state, 'reset-week', NOW + 4500, handlers);

  assert.equal(fired, false);
  assert.equal(next.weekReset, undefined, 'the handler never ran');
  assert.deepEqual(next.ui.twotap, { id: 'reset-week', at: NOW + 4500 }, 're-armed at the new tap time');
});

test('twoTapAction: never mutates the input state', () => {
  const state = { ui: { twotap: { id: 'reset-week', at: NOW } } };
  const frozenArm = { ...state.ui.twotap };
  twoTapAction(state, 'reset-week', NOW + 1000, { 'reset-week': (s) => ({ ...s, x: 1 }) });
  assert.deepEqual(state.ui.twotap, frozenArm);
});

// ---------------------------------------------------------------------------
// isArmed
// ---------------------------------------------------------------------------

test('isArmed: true for the armed id within 4s, false past it or for another id', () => {
  const state = { ui: { twotap: { id: 'reset-week', at: NOW } } };
  assert.equal(isArmed(state, 'reset-week', NOW + 3999), true);
  assert.equal(isArmed(state, 'reset-week', NOW + 4001), false);
  assert.equal(isArmed(state, 'reset-maxes', NOW + 100), false);
  assert.equal(isArmed({ ui: {} }, 'reset-week', NOW), false);
});

// ---------------------------------------------------------------------------
// bindTwoTap: a minimal fake DOM exercising the delegated click wiring.
// `closest` walks a parent chain and matches '*' or a bare `[data-x]`
// attribute selector -- enough for this control, not a general CSS engine.
// ---------------------------------------------------------------------------

function matchesSelector(node, selector) {
  if (selector === '*') return true;
  const m = /^\[data-([a-z-]+)\]$/.exec(selector);
  if (!m) return false;
  const key = m[1].replace(/-([a-z])/g, (_, c) => c.toUpperCase());
  return Boolean(node.dataset) && Object.prototype.hasOwnProperty.call(node.dataset, key);
}

function makeElement({ dataset = {}, parent = null } = {}) {
  const el = { dataset, parentElement: parent };
  el.closest = (selector) => {
    let node = el;
    while (node) {
      if (matchesSelector(node, selector)) return node;
      node = node.parentElement;
    }
    return null;
  };
  return el;
}

function fakeRoot() {
  const handlers = {};
  return {
    addEventListener(ev, fn) {
      (handlers[ev] = handlers[ev] || []).push(fn);
    },
    removeEventListener(ev, fn) {
      handlers[ev] = (handlers[ev] || []).filter((f) => f !== fn);
    },
    contains: () => true,
    click(el) {
      (handlers.click || []).forEach((fn) => fn({ target: el }));
    },
  };
}

function fakeStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, value),
  };
}

test('bindTwoTap: a first click arms the button; a second click within the window fires the handler', () => {
  const store = createStore({ ui: {} }, { storage: fakeStorage() });
  const root = fakeRoot();
  const button = makeElement({ dataset: { twotap: 'reset-week' } });
  let fired = 0;

  bindTwoTap(root, store, { 'reset-week': (s) => { fired++; return { ...s, done: true }; } });

  root.click(button);
  assert.ok(isArmed(store.get(), 'reset-week'), 'armed after the first tap');
  assert.equal(fired, 0);

  root.click(button);
  assert.equal(fired, 1, 'fired on the second tap');
  assert.equal(store.get().done, true);
  assert.equal(store.get().ui.twotap, null, 'disarmed after firing');
});

test('bindTwoTap: a tap on anything else disarms without firing', () => {
  const store = createStore({ ui: {} }, { storage: fakeStorage() });
  const root = fakeRoot();
  const button = makeElement({ dataset: { twotap: 'reset-week' } });
  const elsewhere = makeElement({ dataset: {} });
  let fired = 0;

  bindTwoTap(root, store, { 'reset-week': (s) => { fired++; return s; } });

  root.click(button);
  assert.ok(isArmed(store.get(), 'reset-week'));

  root.click(elsewhere);
  assert.equal(fired, 0);
  assert.equal(store.get().ui.twotap, null);
});

test('bindTwoTap: arming one id disarms whatever else was armed', () => {
  const store = createStore({ ui: {} }, { storage: fakeStorage() });
  const root = fakeRoot();
  const a = makeElement({ dataset: { twotap: 'reset-week' } });
  const b = makeElement({ dataset: { twotap: 'reset-maxes' } });

  bindTwoTap(root, store, { 'reset-week': (s) => s, 'reset-maxes': (s) => s });

  root.click(a);
  assert.ok(isArmed(store.get(), 'reset-week'));

  root.click(b);
  assert.ok(isArmed(store.get(), 'reset-maxes'));
  assert.ok(!isArmed(store.get(), 'reset-week'), 'the first arm is gone');
});

// ---------------------------------------------------------------------------
// Source test: every `id: '<id>'` passed to `renderTwoTap({...})` anywhere
// in the UI has a matching quoted key in some `bindTwoTap(root, store,
// {...})` handlers object somewhere in the UI. Checked across the whole
// set of screen files rather than file-by-file, since a card type
// (lift/cardio) renders its own control but the session screen wires it
// centrally (one `bindTwoTap` call per screen -- see each bind*'s own
// comment). Plain text matching, not a CSS/JS parser -- enough to catch a
// control rendered with no handler wired for it anywhere (the literal
// `data-twotap="<id>"` attribute itself only exists in confirm.js's own
// template, built from that `id`, so this checks the id each screen
// *passes in* rather than the rendered HTML).
// ---------------------------------------------------------------------------

test('every renderTwoTap id in the UI has a handler registered somewhere in the UI', () => {
  const files = [
    'src/ui/home.js',
    'src/ui/editweek.js',
    'src/ui/maxes.js',
    'src/ui/lift.js',
    'src/ui/cardio.js',
    'src/ui/session.js',
    'src/ui/history.js',
  ];

  const ids = new Set();
  const handlerKeys = new Set();

  for (const file of files) {
    const src = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
    for (const m of src.matchAll(/renderTwoTap\(\{[\s\S]*?id:\s*['"]([a-z0-9-]+)['"]/g)) {
      ids.add(m[1]);
    }
    for (const call of src.matchAll(/bindTwoTap\([\s\S]*?\{([\s\S]*?)\}\s*\)/g)) {
      for (const m of call[1].matchAll(/['"]([a-z0-9-]+)['"]\s*:/g)) {
        handlerKeys.add(m[1]);
      }
    }
  }

  assert.ok(ids.size > 0, 'expected at least one data-twotap control across the UI');
  for (const id of ids) {
    assert.ok(handlerKeys.has(id), `renderTwoTap id "${id}" has no matching handler key in any bindTwoTap(...) call`);
  }
});
