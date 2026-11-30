import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { defaultState } from '../src/schema.js';
import { ensureWeek, orderedWeek } from '../src/week.js';
import { LIFTS } from '../src/program.js';
import { workingWeight, PCT } from '../src/percent.js';
import { setMax, resolveMax } from '../src/maxes.js';
import { startSession, checkRow, activeLive } from '../src/session.js';
import { createStore } from '../src/store.js';
import { offAll } from '../src/ui/dom.js';
import {
  renderMaxes,
  liftsInWeek,
  bindMaxes,
  nudgeAction,
  saveCurrent,
  startRedoSetup,
} from '../src/ui/maxes.js';
import { renderSheet, bindSheet } from '../src/ui/sheet.js';

// Anchored to Nov 27 2026 (week 2026-W48), matching the other ui-*.test.js
// files' convention. DEFAULT_WEEK's pairingIds (and so every pairing's
// sets/reps) do not depend on the date -- only week.key does.
function buildState() {
  let state = defaultState();
  state = ensureWeek(state, new Date(2026, 10, 27));
  return state;
}

// Replicates the production "first pairing in the current week containing
// this lift" lookup independently, so the preview assertion below is
// computed from real program data rather than a hardcoded number.
function benchPrescriptionInWeek(state) {
  const rows = orderedWeek(state.week.slots);
  for (const row of rows) {
    const entry = row.pairing.lifts.find((l) => l.exerciseId === 'barbell-bench-press');
    if (entry) return entry;
  }
  return null;
}

// ---------------------------------------------------------------------------
// renderMaxes: list
// ---------------------------------------------------------------------------

test('renderMaxes: lists every lift grouped under uppercase group labels', () => {
  const html = renderMaxes(buildState(), {});

  for (const group of ['CHEST', 'BACK', 'SHOULDERS', 'QUADS', 'HAMSTRINGS', 'GLUTES', 'CALVES', 'BICEPS', 'TRICEPS', 'CORE']) {
    assert.ok(html.includes(group), `expected group label ${group}`);
  }
  for (const lift of Object.values(LIFTS)) {
    assert.ok(html.includes(lift.name), `expected lift name ${lift.name}`);
  }
});

function sliceRow(html, slug) {
  const start = html.indexOf(`data-open="${slug}"`);
  const next = html.indexOf('data-open="', start + 1);
  return html.slice(start, next === -1 ? html.length : next);
}

test('renderMaxes: bench shows 205 lb and "set by you"', () => {
  const html = renderMaxes(buildState(), {});
  const row = sliceRow(html, 'barbell-bench-press');

  assert.ok(row.includes('205 lb'));
  assert.ok(row.includes('set by you'));
});

test('renderMaxes: an unset lift shows "estimated · tap to set"', () => {
  const html = renderMaxes(buildState(), {});
  assert.ok(html.includes('estimated &middot; tap to set'));
});

test('renderMaxes: estimated tag uses muted, not accent color', () => {
  const html = renderMaxes(buildState(), {});
  // The tag should have class="tag-estimated muted" (not accent)
  assert.ok(html.includes('class="tag-estimated muted">estimated'), 'estimated tag should have muted class, not accent');
  assert.ok(!html.includes('class="tag-estimated accent"'), 'estimated tag should not have accent class');
});

test('renderMaxes: a "Starting weights" button sits above the renamed "Fine-tune one by one"', () => {
  const html = renderMaxes(buildState(), {});
  assert.ok(html.includes('data-starting-weights'), 'expected a Starting weights entry point');
  assert.ok(html.includes('>Starting weights<'));
  assert.ok(html.includes('>Fine-tune one by one<'), '"Redo setup" is renamed');
  assert.ok(!html.includes('>Redo setup<'), 'the old label is gone');
  assert.ok(
    html.indexOf('data-starting-weights') < html.indexOf('data-setup>'),
    'Starting weights sits above Fine-tune one by one'
  );
});

test('renderMaxes: a nudge/− + controls exist per row', () => {
  const html = renderMaxes(buildState(), {});
  assert.ok(html.includes('data-nudge="barbell-bench-press" data-dir="-1"'));
  assert.ok(html.includes('data-nudge="barbell-bench-press" data-dir="1"'));
});

// ---------------------------------------------------------------------------
// Reset to starting weights (1.4.0)
// ---------------------------------------------------------------------------

test('renderMaxes: shows the danger-tone "Reset to starting weights" two-tap at the bottom of the list', () => {
  const html = renderMaxes(buildState(), {});
  assert.match(html, /class="two-tap danger" data-twotap="reset-maxes">Reset to starting weights</);
});

test('renderMaxes: armed shows the confirm label', () => {
  let state = buildState();
  state = { ...state, ui: { twotap: { id: 'reset-maxes', at: Date.now() } } };
  const html = renderMaxes(state, {});
  assert.match(
    html,
    /class="two-tap armed danger" data-twotap="reset-maxes">Tap again to clear every max</
  );
});

test('renderMaxes: shows "+10 earned" when adjusts[slug] === 10', () => {
  let state = buildState();
  state = { ...state, adjusts: { ...state.adjusts, 'dumbbell-row': 10 } };
  const html = renderMaxes(state, {});
  assert.ok(html.includes('+10 earned'));
});

test('renderMaxes: after setMax, the earned tag is gone and the new max is shown', () => {
  let state = buildState();
  state = { ...state, adjusts: { ...state.adjusts, 'dumbbell-row': 12 } };
  assert.ok(renderMaxes(state, {}).includes('+12 earned'));

  state = setMax(state, 'dumbbell-row', 70);
  const html = renderMaxes(state, {});
  assert.ok(!html.includes('+12 earned'));
  assert.equal(state.adjusts['dumbbell-row'], undefined);
  assert.ok(sliceRow(html, 'dumbbell-row').includes('70 lb'));
});

// ---------------------------------------------------------------------------
// renderMaxes: max sheet (state.ui.maxes.sheet, not params)
// ---------------------------------------------------------------------------

test('renderMaxes: an open sheet shows the mode toggle and a preview matching real program numbers', () => {
  const state = { ...buildState(), ui: { maxes: { sheet: 'barbell-bench-press', mode: 'one', value: 205, reps: 5, weight: 180 } } };
  const html = renderMaxes(state, {});

  assert.ok(html.includes('One rep max'));
  assert.ok(html.includes('Rep max'));

  const entry = benchPrescriptionInWeek(state);
  const step = LIFTS['barbell-bench-press'].step;
  const w = workingWeight({ max: 205, reps: entry.reps, step, adjust: 0 });
  const pct = Math.round(PCT[entry.reps] * 100);
  const expectedPreview = `Today: ${entry.sets} sets of ${entry.reps} at ${w} lb (${pct}%)`;

  assert.ok(html.includes(expectedPreview), `expected preview "${expectedPreview}"`);
});

test('renderMaxes: an open sheet for an unset lift still renders (no throw) and shows Save/Cancel', () => {
  const state = { ...buildState(), ui: { maxes: { sheet: 'dumbbell-row', mode: 'rep', value: 70, reps: 8, weight: 55 } } };
  const html = renderMaxes(state, {});

  assert.ok(html.includes('data-save'));
  assert.ok(html.includes('data-cancel'));
  assert.ok(html.includes('Save'));
  assert.ok(html.includes('Cancel'));
});

// ---------------------------------------------------------------------------
// renderMaxes: redo setup (state.ui.maxes.setup, not params)
// ---------------------------------------------------------------------------

test('renderMaxes: redo setup step 0 shows "Setup · 1 of N" with N from liftsInWeek, Next, and Skip', () => {
  const base = buildState();
  const n = liftsInWeek(base).length;
  const state = { ...base, ui: { maxes: { setup: 0, mode: 'one', value: 150, reps: 5, weight: 130 } } };
  const html = renderMaxes(state, {});

  assert.ok(html.includes(`Setup &middot; 1 of ${n}`));
  assert.ok(html.includes('Next'));
  assert.ok(html.includes('Skip, estimate for me'));
  assert.ok(html.includes('data-setup-exit'), 'expected a "‹ Maxes" exit control in the redo-setup flow');
});

test('renderMaxes: redo setup past the last lift shows the done screen', () => {
  const base = buildState();
  const n = liftsInWeek(base).length;
  const state = { ...base, ui: { maxes: { setup: n, mode: 'one', value: 0, reps: 5, weight: 0 } } };
  const html = renderMaxes(state, {});

  assert.ok(html.includes('Done. Your weights are set.'));
  assert.ok(html.includes('Back to maxes'));
});

// ---------------------------------------------------------------------------
// liftsInWeek
// ---------------------------------------------------------------------------

test('liftsInWeek: no duplicates, includes barbell-bench-press', () => {
  const slugs = liftsInWeek(buildState());
  assert.equal(new Set(slugs).size, slugs.length);
  assert.ok(slugs.includes('barbell-bench-press'));
});

test('liftsInWeek: every slug is a real lift, order matches orderedWeek first-seen', () => {
  const state = buildState();
  const slugs = liftsInWeek(state);
  for (const slug of slugs) {
    assert.ok(LIFTS[slug], `${slug} should be a key in LIFTS`);
  }
  // First pairing in orderedWeek is back-biceps, whose first lift is
  // barbell-row -- it should come first.
  assert.equal(slugs[0], 'barbell-row');
});

// ---------------------------------------------------------------------------
// bindMaxes: reentrant store.set on nav-param open must not double-bind
// ---------------------------------------------------------------------------

function fakeStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, value),
  };
}

function fakeRoot() {
  let count = 0;
  const root = {
    innerHTML: '',
    addEventListener(ev, fn) {
      count++;
    },
    removeEventListener(ev, fn) {
      count--;
    },
    querySelector: () => null,
    querySelectorAll: () => [],
  };
  return { root, getCount: () => count };
}

// Mimics app.js's renderCurrent: offAll, re-render the screen's HTML, bind.
function mimicRenderCurrent(root, store, nav) {
  offAll(root);
  root.innerHTML = renderMaxes(store.get(), nav.current.params);
  bindMaxes(root, store, nav);
}

// ---------------------------------------------------------------------------
// startRedoSetup: the pure state transition the list's "Fine-tune one by
// one" button triggers -- shared with the Starting weights screen's own
// "Fine-tune one by one" link so both start the same flow.
// ---------------------------------------------------------------------------

test('startRedoSetup: opens the redo-setup flow at step 0, seeded for the first lift in the week', () => {
  const state = buildState();
  const next = startRedoSetup(state);
  const first = liftsInWeek(state)[0];

  assert.equal(next.ui.maxes.setup, 0);
  assert.equal(next.ui.maxes.sheet, null);
  assert.equal(next.ui.maxes.returnTo, null);
  assert.equal(next.ui.maxes.value, resolveMax(state, first).max);
});

// A root that actually exercises `on()`'s delegation: addEventListener
// captures the wrapped handler by event name, and a fake click event with a
// `target` whose `closest` returns a matching stub element fires it --
// unlike `fakeRoot()` above, which only counts (de)registrations.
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
  };
}

// ---------------------------------------------------------------------------
// Maxes honors `returnTo: 'setup'` (opened from the Starting weights
// screen's "I only know a rep max" link) the same way it already honors
// `returnTo: 'session'` -- Cancel and Save both navigate back, and either
// one clears the setup draft so the screen re-seeds from the saved max.
// ---------------------------------------------------------------------------

test('bindMaxes: Cancel with returnTo "setup" navigates back to setup and keeps the draft unchanged', () => {
  let state = buildState();
  state = {
    ...state,
    ui: {
      setup: { bodyWeight: 215, bench: 205, squat: 225, level: 'intermediate' },
      maxes: { sheet: 'barbell-bench-press', setup: null, returnTo: 'setup', mode: 'one', value: 215, reps: 5, weight: 180 },
    },
  };
  const store = createStore(state, { storage: fakeStorage() });
  const root = clickableRoot();
  const calls = [];
  const nav = { current: { screen: 'maxes', params: {} }, go: (screen) => calls.push(screen) };

  bindMaxes(root, store, nav);
  root.click('[data-cancel]');

  assert.deepEqual(calls, ['setup']);
  const setup = store.get().ui.setup;
  assert.equal(setup.bodyWeight, 215, 'body weight is unchanged');
  assert.equal(setup.bench, 205, 'bench is unchanged');
  assert.equal(setup.squat, 225, 'squat is unchanged');
  assert.equal(setup.level, 'intermediate', 'level is unchanged');
});

test('bindMaxes: Save with returnTo "setup" navigates back and re-seeds only the saved lift, clearing level if it differs from template', () => {
  let state = buildState();
  state = {
    ...state,
    ui: {
      setup: { bodyWeight: 215, bench: 205, squat: 225, level: 'intermediate' },
      maxes: { sheet: 'barbell-bench-press', setup: null, returnTo: 'setup', mode: 'one', value: 215, reps: 5, weight: 180 },
    },
  };
  const store = createStore(state, { storage: fakeStorage() });
  const root = clickableRoot();
  const calls = [];
  const nav = { current: { screen: 'maxes', params: {} }, go: (screen) => calls.push(screen) };

  bindMaxes(root, store, nav);
  root.click('[data-save]');

  assert.deepEqual(calls, ['setup']);
  assert.equal(store.get().maxes['barbell-bench-press'].max, 215, 'the save itself still happened');
  const setup = store.get().ui.setup;
  assert.equal(setup.bodyWeight, 215, 'body weight is unchanged');
  assert.equal(setup.bench, 215, 'bench is updated from the sheet');
  assert.equal(setup.squat, 225, 'squat is unchanged');
  // 215 differs from template 0.95 * 215 = 204.25 -> 205, so level is cleared
  assert.equal(setup.level, null, 'level is cleared because saved bench differs from template');
});

test('bindMaxes: opening via { slug, returnTo } nav params does not double-bind listeners', () => {
  const store = createStore(buildState(), { storage: fakeStorage() });
  const { root, getCount } = fakeRoot();
  const nav = { current: { screen: 'maxes', params: { slug: 'barbell-bench-press', returnTo: 'session' } }, go() {} };

  store.subscribe(() => mimicRenderCurrent(root, store, nav));
  mimicRenderCurrent(root, store, nav); // triggers the first bind

  const paramsOpenCount = getCount();

  // Plain open: same lift's sheet already open via state, no nav params
  // to consume, for comparison.
  let plainState = buildState();
  plainState = {
    ...plainState,
    ui: { maxes: { sheet: 'barbell-bench-press', setup: null, returnTo: 'session', mode: 'one', value: 205, reps: 5, weight: 180 } },
  };
  const plainStore = createStore(plainState, { storage: fakeStorage() });
  const { root: plainRoot, getCount: getPlainCount } = fakeRoot();
  const plainNav = { current: { screen: 'maxes', params: {} }, go() {} };

  plainStore.subscribe(() => mimicRenderCurrent(plainRoot, plainStore, plainNav));
  mimicRenderCurrent(plainRoot, plainStore, plainNav);

  assert.equal(paramsOpenCount, getPlainCount(), `param-opened listener count (${paramsOpenCount}) should equal plain-open count (${getPlainCount()})`);
});

// ---------------------------------------------------------------------------
// Regression (reviewer's Minor on the render-loop disarm fix): the
// `reset-maxes` two-tap handler, wired inline inside `bindMaxes`, both
// resets the maxes and sends `nav.go('setup')` -- locked in here through
// the real `bindTwoTap`/`twoTapAction` wiring (arm, then fire), not a
// hand-rolled copy of the inline handler, so a later edit to either half
// of it fails this test rather than drifting unnoticed.
// ---------------------------------------------------------------------------

function matchesTwotapSelector(node, selector) {
  if (selector === '*') return true;
  const m = /^\[data-([a-z-]+)\]$/.exec(selector);
  if (!m) return false;
  const key = m[1].replace(/-([a-z])/g, (_, c) => c.toUpperCase());
  return Boolean(node.dataset) && Object.prototype.hasOwnProperty.call(node.dataset, key);
}

function makeTwotapElement({ dataset = {}, parent = null } = {}) {
  const el = { dataset, parentElement: parent };
  el.closest = (selector) => {
    let node = el;
    while (node) {
      if (matchesTwotapSelector(node, selector)) return node;
      node = node.parentElement;
    }
    return null;
  };
  return el;
}

function twotapRoot() {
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
    click(el) {
      (handlers.click || []).forEach((fn) => fn({ target: el }));
    },
  };
}

test('bindMaxes: the reset-maxes two-tap, once fired, resets maxes/setupDone and calls nav.go("setup")', () => {
  const store = createStore(buildState(), { storage: fakeStorage() });
  const root = twotapRoot();
  const calls = [];
  const nav = { current: { screen: 'maxes', params: {} }, go: (screen) => calls.push(screen) };
  const button = makeTwotapElement({ dataset: { twotap: 'reset-maxes' } });

  bindMaxes(root, store, nav);
  root.click(button); // arms
  root.click(button); // fires through twoTapAction

  assert.deepEqual(calls, ['setup'], 'nav.go was called with "setup"');

  const next = store.get();
  assert.equal(next.setupDone, false, 'setupDone drops back to false');
  // Compared field-by-field rather than a deepEqual against a second
  // `defaultState()` call: both stamp `setAt` with the real wall clock at
  // call time, a millisecond apart, which made this assertion flaky.
  const seeded = defaultState().maxes;
  assert.deepEqual(Object.keys(next.maxes).sort(), Object.keys(seeded).sort(), 'same lifts as the seeded defaults');
  for (const slug of Object.keys(seeded)) {
    assert.equal(next.maxes[slug].max, seeded[slug].max, `${slug} reverts to its seeded max`);
    assert.equal(next.maxes[slug].source, seeded[slug].source, `${slug} reverts to its seeded source`);
  }
});

// ---------------------------------------------------------------------------
// sheet.js (shared component)
// ---------------------------------------------------------------------------

test('renderSheet: backdrop + sheet markup with handle, title, body', () => {
  const html = renderSheet({ title: 'Barbell Bench Press', body: '<p>hi</p>' });
  assert.ok(html.includes('data-sheet-close'));
  assert.ok(html.includes('class="sheet enter"'));
  assert.ok(html.includes('class="handle"'));
  assert.ok(html.includes('<h2 id="sheet-title" tabindex="-1">Barbell Bench Press</h2>'));
  assert.ok(html.includes('<p>hi</p>'));
});

test('renderSheet: sheet renders with the "enter" class so the slide-up transition has somewhere to animate from', () => {
  const html = renderSheet({ title: 'Barbell Bench Press', body: '<p>hi</p>' });
  assert.ok(html.includes('class="sheet enter"'), 'expected the sheet element to carry an "enter" class on first render');
});

test('bindSheet: clicking the backdrop (matching [data-sheet-close]) calls onClose', () => {
  let closed = false;
  const listeners = [];
  const fakeEl = { closest: (sel) => (sel === '[data-sheet-close]' ? fakeEl : null) };
  const root = {
    addEventListener(ev, fn) {
      listeners.push([ev, fn]);
    },
    removeEventListener() {},
    contains(el) {
      return el === fakeEl;
    },
  };

  bindSheet(root, { onClose: () => (closed = true) });
  const [, handler] = listeners[0];
  handler({ target: fakeEl });

  assert.equal(closed, true);
});

// ---------------------------------------------------------------------------
// Mid-session max changes must recompute the live session's unchecked rows
// (finding 5 / spec: "A mid-session change recomputes that exercise's
// remaining unchecked rows immediately"). Previously only the sheet's Save
// did it, and only when it had been opened from a lift card's Adjust.
// ---------------------------------------------------------------------------

function liveState() {
  const now = new Date(2026, 10, 27, 9, 0).getTime();
  let state = defaultState(new Date(now));
  state = ensureWeek(state, new Date(now));
  // Slot 3 is chest-triceps: cards[0] is the bench card.
  return startSession(state, 3, now);
}

function benchRowWeights(state) {
  return activeLive(state).cards[0].rows.map((r) => r.prescribedWeight);
}

test('nudgeAction: a list nudge recomputes the live session unchecked rows', () => {
  const state = liveState();
  const before = benchRowWeights(state);

  const next = nudgeAction(state, 'barbell-bench-press', 1);
  const after = benchRowWeights(next);

  const step = LIFTS['barbell-bench-press'].step;
  const reps = activeLive(state).cards[0].rows[0].prescribedReps;
  const expected = workingWeight({
    max: 205 + step,
    reps,
    step,
    min: LIFTS['barbell-bench-press'].min,
  });

  assert.notDeepEqual(after, before, 'rows should have moved');
  assert.ok(
    after.every((w) => w === expected),
    `every unchecked bench row should read ${expected}, got ${after.join(',')}`
  );
  assert.deepEqual(activeLive(next).cards[0].rows.map((r) => r.weight), after);
});

test('nudgeAction: a checked row keeps the weight it was actually lifted at', () => {
  let state = liveState();
  state = checkRow(state, 0, 0, Date.now());
  const lifted = activeLive(state).cards[0].rows[0].weight;

  const next = nudgeAction(state, 'barbell-bench-press', 1);

  assert.equal(activeLive(next).cards[0].rows[0].weight, lifted);
  assert.notEqual(activeLive(next).cards[0].rows[1].weight, lifted);
});

test('saveCurrent: saving the sheet recomputes rows even without returnTo session', () => {
  const state = liveState();
  const withSheet = {
    ...state,
    ui: {
      maxes: {
        sheet: 'barbell-bench-press',
        setup: null,
        returnTo: null,
        mode: 'one',
        value: 245,
        reps: 5,
        weight: 200,
      },
    },
  };

  const next = saveCurrent(withSheet);
  const reps = activeLive(state).cards[0].rows[0].prescribedReps;
  const lift = LIFTS['barbell-bench-press'];
  const expected = workingWeight({ max: 245, reps, step: lift.step, min: lift.min });

  assert.ok(
    benchRowWeights(next).every((w) => w === expected),
    `rows should read ${expected}, got ${benchRowWeights(next).join(',')}`
  );
});

test('nudgeAction: with no live session it is just a max change', () => {
  const state = buildState();
  const next = nudgeAction(state, 'barbell-bench-press', -1);

  assert.equal(activeLive(next), null);
  assert.equal(next.maxes['barbell-bench-press'].max, 205 - LIFTS['barbell-bench-press'].step);
});

// ---------------------------------------------------------------------------
// F12 (P1): Redo setup's `Next` arrived ~95% covered by the fixed tab bar.
// It rides the same sticky band as a session card's primary, which
// `#app.has-tabs .card-primary` lifts above the tabs.
// ---------------------------------------------------------------------------

test('renderMaxes: redo setup keeps Next and the estimate link in a sticky band', () => {
  const state = { ...buildState(), ui: { maxes: { sheet: null, setup: 0, mode: 'one', value: 205, reps: 5, weight: 180 } } };
  const html = renderMaxes(state);

  assert.match(
    html,
    /<div class="card-primary">\s*<button[^>]*data-next>Next<\/button>\s*<button[^>]*data-skip-est>[^<]*<\/button>\s*<\/div>/,
    'Next and the quiet estimate link belong to one band'
  );
});

// ---------------------------------------------------------------------------
// F2 (P0): the sheet re-renders on every tap inside it, and `renderSheet`
// always emits `class="sheet enter"` -- so each +/-/mode tap restarted the
// 250ms slide from translateY(100%) (measured: settled at top 313, tapped
// `+`, back at top 812) and yanked focus to the title. Job 4 is "correct a
// max in seconds". The slide and the focus move belong to opening the
// sheet, which `bindSheet` now tells apart by sheet id.
// ---------------------------------------------------------------------------

function fakeClassList(initial) {
  const list = new Set(initial);
  return {
    list,
    add: (c) => list.add(c),
    remove: (c) => list.delete(c),
    contains: (c) => list.has(c),
  };
}

function fakeSheetRoot() {
  const title = { focused: 0, focus() { this.focused += 1; } };
  const sheet = {
    classList: fakeClassList(['sheet', 'enter']),
    querySelector: (sel) => (sel === '#sheet-title' ? title : null),
  };
  const backdrop = { classList: fakeClassList(['backdrop', 'enter']) };
  return {
    title,
    sheet,
    backdrop,
    addEventListener() {},
    removeEventListener() {},
    contains() {
      return true;
    },
    querySelector(sel) {
      if (sel === '.sheet') return sheet;
      if (sel === '.backdrop') return backdrop;
      if (sel === '.sheet #sheet-title') return title;
      return null;
    },
  };
}

test('bindSheet: opening a sheet plays the slide and moves focus to the title', () => {
  const root = fakeSheetRoot();
  bindSheet(root, { onClose() {}, sheetId: 'open-once' });

  assert.ok(!root.sheet.classList.contains('enter'), 'the sheet settles at its open position');
  assert.ok(!root.backdrop.classList.contains('enter'), 'and the backdrop fades in');
  assert.equal(root.title.focused, 1, 'opening a dialog moves focus into it');
});

test('bindSheet: a re-render while the same sheet is open replays neither the slide nor the focus move', () => {
  const first = fakeSheetRoot();
  bindSheet(first, { onClose() {}, sheetId: 'held-open' });
  assert.equal(first.title.focused, 1);

  // Tapping `+` inside the sheet: same sheet, fresh markup.
  const again = fakeSheetRoot();
  bindSheet(again, { onClose() {}, sheetId: 'held-open' });

  assert.ok(!again.sheet.classList.contains('enter'), 'it is already open, so it just is');
  assert.ok(!again.backdrop.classList.contains('enter'));
  assert.equal(again.title.focused, 0, 'focus stays on the stepper that was tapped');
});

test('bindSheet: closing and reopening animates again', () => {
  bindSheet(fakeSheetRoot(), { onClose() {}, sheetId: 'reopened' });

  // Closed: the screen re-renders with no sheet in it at all.
  const closed = { addEventListener() {}, removeEventListener() {}, contains: () => true, querySelector: () => null };
  bindSheet(closed, { onClose() {}, sheetId: null });

  const reopened = fakeSheetRoot();
  bindSheet(reopened, { onClose() {}, sheetId: 'reopened' });
  assert.equal(reopened.title.focused, 1, 'a second open is an open');
});

test('bindSheet: a different sheet is a fresh open', () => {
  bindSheet(fakeSheetRoot(), { onClose() {}, sheetId: 'lift-a' });
  const other = fakeSheetRoot();
  bindSheet(other, { onClose() {}, sheetId: 'lift-b' });
  assert.equal(other.title.focused, 1);
});

test('bindMaxes / bindEditWeek pass the open sheet identity to bindSheet', () => {
  const maxesSrc = fs.readFileSync(new URL('../src/ui/maxes.js', import.meta.url), 'utf8');
  const ewSrc = fs.readFileSync(new URL('../src/ui/editweek.js', import.meta.url), 'utf8');
  assert.match(maxesSrc, /bindSheet\(root, \{[^}]*sheetId/s, 'Maxes names its sheet');
  assert.match(ewSrc, /bindSheet\(root, \{[^}]*sheetId/s, 'Edit week names its sheet');
});

test('bindSheet: a second render inside the opening frame still gets the focus move, once', () => {
  // Any other `store.set` in the same task re-renders the screen (the
  // app's own visibilitychange listener does exactly this), so the node
  // the animation frame captured is detached by the time it runs. With a
  // real rAF the frame is deferred, so this one is too.
  const frames = [];
  const realRaf = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = (fn) => frames.push(fn);

  try {
    const first = fakeSheetRoot();
    bindSheet(first, { onClose() {}, sheetId: 'two-renders' });
    assert.equal(frames.length, 1, 'the open scheduled a frame');

    const second = fakeSheetRoot();
    bindSheet(second, { onClose() {}, sheetId: 'two-renders' });
    assert.equal(second.title.focused, 1, 'focus lands on the markup still on screen');

    frames.forEach((fn) => fn());
    assert.equal(first.title.focused, 0, 'and never on the detached one');

    // A later tap inside the open sheet moves nothing.
    const third = fakeSheetRoot();
    bindSheet(third, { onClose() {}, sheetId: 'two-renders' });
    assert.equal(third.title.focused, 0);
  } finally {
    if (realRaf === undefined) {
      delete globalThis.requestAnimationFrame;
    } else {
      globalThis.requestAnimationFrame = realRaf;
    }
  }
});
