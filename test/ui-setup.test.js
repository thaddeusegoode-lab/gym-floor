import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultState } from '../src/schema.js';
import { ensureWeek } from '../src/week.js';
import { createStore } from '../src/store.js';
import { setMax } from '../src/maxes.js';
import { renderSetup, bindSetup } from '../src/ui/setup.js';

// Anchored to Nov 27 2026 (week 2026-W48), matching the other ui-*.test.js
// files' convention.
function buildState() {
  let state = defaultState();
  state = ensureWeek(state, new Date(2026, 10, 27));
  return state;
}

function fakeStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, value),
  };
}

// A root that exercises `on()`'s real delegation, same pattern as
// ui-maxes.test.js's clickableRoot.
function clickableRoot() {
  const handlers = {};
  return {
    addEventListener(ev, fn) {
      (handlers[ev] = handlers[ev] || []).push(fn);
    },
    removeEventListener(ev, fn) {
      handlers[ev] = (handlers[ev] || []).filter((f) => f !== fn);
    },
    contains: () => true,
    querySelector: () => null,
    querySelectorAll: () => [],
    click(selector) {
      const target = { closest: (sel) => (sel === selector ? target : null), dataset: {} };
      (handlers.click || []).forEach((fn) => fn({ target }));
    },
    clickWithDataset(selector, dataset) {
      const target = { closest: (sel) => (sel === selector ? target : null), dataset };
      (handlers.click || []).forEach((fn) => fn({ target }));
    },
  };
}

// ---------------------------------------------------------------------------
// renderSetup
// ---------------------------------------------------------------------------

test('renderSetup: shows the headline, three level chips, three stepper rows, preview lines, and the three actions', () => {
  const html = renderSetup(buildState());

  assert.ok(html.includes('Starting weights'));
  assert.ok(html.includes('data-level="beginner"'));
  assert.ok(html.includes('data-level="intermediate"'));
  assert.ok(html.includes('data-level="advanced"'));
  assert.ok(html.includes('Body weight'));
  assert.ok(html.includes('Bench max'));
  assert.ok(html.includes('Squat max'));
  assert.ok(html.includes('Bench day'));
  assert.ok(html.includes('Squat day'));
  assert.ok(html.includes('estimated from these'));
  assert.ok(html.includes('Set my weights'));
  assert.ok(html.includes('Fine-tune one by one'));
  assert.ok(html.includes('Skip for now'));
});

test('renderSetup: preview uses "sets of" for prescriptions, not "×"', () => {
  const html = renderSetup(buildState());

  assert.ok(html.includes('sets of'));
  assert.ok(!html.includes('&times;'), 'preview should not use × (reserved for weight × reps in logged sets)');
});

test('renderSetup: seeds body weight/bench/squat from state when there is no draft yet', () => {
  const html = renderSetup(buildState());
  // defaultState(): bodyWeight 215, bench 205, squat 225.
  assert.ok(html.includes('215'));
  assert.ok(html.includes('205'));
  assert.ok(html.includes('225'));
});

test('renderSetup: the selected level chip carries "on"', () => {
  let state = buildState();
  state = { ...state, ui: { setup: { bodyWeight: 215, bench: 205, squat: 260, level: 'advanced' } } };
  const html = renderSetup(state);

  assert.match(html, /class="chip on" data-level="advanced"/);
  assert.ok(!/class="chip on" data-level="beginner"/.test(html));
  assert.ok(!/class="chip on" data-level="intermediate"/.test(html));
});

test('renderSetup: no "‹ Maxes" control when setupDone is false (first run)', () => {
  const state = { ...buildState(), setupDone: false };
  const html = renderSetup(state);

  assert.ok(!html.includes('data-setup-back'));
  assert.ok(!html.includes('&lsaquo; Maxes'));
});

test('renderSetup: a "‹ Maxes" control is present when setupDone is true', () => {
  const state = { ...buildState(), setupDone: true };
  const html = renderSetup(state);

  assert.ok(html.includes('data-setup-back'));
  assert.ok(html.includes('&lsaquo; Maxes'));
});

test('renderSetup: the "I only know a rep max" link is wired for both bench and squat', () => {
  const html = renderSetup(buildState());
  assert.ok(html.includes('data-repmax="barbell-bench-press"'));
  assert.ok(html.includes('data-repmax="barbell-back-squat"'));
});

// ---------------------------------------------------------------------------
// bindSetup
// ---------------------------------------------------------------------------

test('bindSetup: tapping a preset chip fills bench/squat from templateMaxes and selects the level', () => {
  const state = buildState();
  const store = createStore(state, { storage: fakeStorage() });
  const root = clickableRoot();
  const nav = { current: { screen: 'setup', params: {} }, go() {} };

  bindSetup(root, store, nav);
  root.clickWithDataset('[data-level]', { level: 'intermediate' });

  const ui = store.get().ui.setup;
  assert.equal(ui.level, 'intermediate');
  // 0.95 * 215 -> 205; 1.20 * 215 -> 260.
  assert.equal(ui.bench, 205);
  assert.equal(ui.squat, 260);
});

test('bindSetup: stepping bench clears the selected preset', () => {
  let state = buildState();
  state = { ...state, ui: { setup: { bodyWeight: 215, bench: 205, squat: 260, level: 'intermediate' } } };
  const store = createStore(state, { storage: fakeStorage() });
  const root = clickableRoot();
  const nav = { current: { screen: 'setup', params: {} }, go() {} };

  bindSetup(root, store, nav);
  root.clickWithDataset('[data-setup-step]', { setupStep: 'bench', delta: '1' });

  const ui = store.get().ui.setup;
  assert.equal(ui.bench, 210);
  assert.equal(ui.level, null);
});

test('bindSetup: stepping body weight recomputes bench/squat when a level is selected', () => {
  let state = buildState();
  state = { ...state, ui: { setup: { bodyWeight: 215, bench: 205, squat: 260, level: 'intermediate' } } };
  const store = createStore(state, { storage: fakeStorage() });
  const root = clickableRoot();
  const nav = { current: { screen: 'setup', params: {} }, go() {} };

  bindSetup(root, store, nav);
  root.clickWithDataset('[data-setup-step]', { setupStep: 'bodyWeight', delta: '1' });

  const ui = store.get().ui.setup;
  // 220 * 0.95 = 209 -> rounds to 210; 220 * 1.20 = 264 -> rounds to 265
  assert.equal(ui.bodyWeight, 220);
  assert.equal(ui.bench, 210);
  assert.equal(ui.squat, 265);
  assert.equal(ui.level, 'intermediate');
});

test('bindSetup: body weight steps by 5 and floors at 80', () => {
  let state = buildState();
  state = { ...state, ui: { setup: { bodyWeight: 80, bench: 205, squat: 225, level: null } } };
  const store = createStore(state, { storage: fakeStorage() });
  const root = clickableRoot();
  const nav = { current: { screen: 'setup', params: {} }, go() {} };

  bindSetup(root, store, nav);
  root.clickWithDataset('[data-setup-step]', { setupStep: 'bodyWeight', delta: '-1' });

  assert.equal(store.get().ui.setup.bodyWeight, 80, 'floored at 80');
});

test('bindSetup: "I only know a rep max" navigates to maxes with returnTo setup', () => {
  const state = buildState();
  const store = createStore(state, { storage: fakeStorage() });
  const root = clickableRoot();
  const calls = [];
  const nav = { current: { screen: 'setup', params: {} }, go: (screen, params) => calls.push([screen, params]) };

  bindSetup(root, store, nav);
  root.clickWithDataset('[data-repmax]', { repmax: 'barbell-bench-press' });

  assert.deepEqual(calls, [['maxes', { slug: 'barbell-bench-press', returnTo: 'setup' }]]);
});

test('bindSetup: "Set my weights" applies the draft and goes home', () => {
  let state = buildState();
  state = { ...state, ui: { setup: { bodyWeight: 200, bench: 215, squat: 275, level: null } } };
  const store = createStore(state, { storage: fakeStorage() });
  const root = clickableRoot();
  const calls = [];
  const nav = { current: { screen: 'setup', params: {} }, go: (screen) => calls.push(screen) };

  bindSetup(root, store, nav);
  root.click('[data-set-weights]');

  const next = store.get();
  assert.equal(next.maxes['barbell-bench-press'].max, 215);
  assert.equal(next.maxes['barbell-back-squat'].max, 275);
  assert.equal(next.bodyWeight, 200);
  assert.equal(next.setupDone, true);
  assert.deepEqual(calls, ['home']);
});

test('bindSetup: "Fine-tune one by one" starts the redo-setup flow and goes to maxes', () => {
  const state = buildState();
  const store = createStore(state, { storage: fakeStorage() });
  const root = clickableRoot();
  const calls = [];
  const nav = { current: { screen: 'setup', params: {} }, go: (screen) => calls.push(screen) };

  bindSetup(root, store, nav);
  root.click('[data-finetune]');

  assert.equal(store.get().ui.maxes.setup, 0);
  assert.deepEqual(calls, ['maxes']);
});

test('bindSetup: "Skip for now" marks setup done without touching maxes, and goes home', () => {
  const state = buildState();
  const store = createStore(state, { storage: fakeStorage() });
  const root = clickableRoot();
  const calls = [];
  const nav = { current: { screen: 'setup', params: {} }, go: (screen) => calls.push(screen) };

  bindSetup(root, store, nav);
  root.click('[data-skip-setup]');

  const next = store.get();
  assert.equal(next.setupDone, true);
  assert.deepEqual(next.maxes, state.maxes);
  assert.deepEqual(calls, ['home']);
});

test('bindSetup: "‹ Maxes" goes back to maxes', () => {
  const state = { ...buildState(), setupDone: true };
  const store = createStore(state, { storage: fakeStorage() });
  const root = clickableRoot();
  const calls = [];
  const nav = { current: { screen: 'setup', params: {} }, go: (screen) => calls.push(screen) };

  bindSetup(root, store, nav);
  root.click('[data-setup-back]');

  assert.deepEqual(calls, ['maxes']);
});

test('bindSetup: using setMax directly (e.g. the rep-max sheet) is reflected on the next render via re-seeding', () => {
  let state = buildState();
  state = setMax(state, 'barbell-bench-press', 230);
  const html = renderSetup(state);
  assert.ok(html.includes('230'));
});
