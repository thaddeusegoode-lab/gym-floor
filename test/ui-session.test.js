import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultState } from '../src/schema.js';
import { ensureWeek } from '../src/week.js';
import { startSession, summaryFromLive, activeLive } from '../src/session.js';
import { renderSession } from '../src/ui/session.js';
import { patchCardioClock } from '../src/ui/cardio.js';

// Slot 3 is the "chest-triceps" pairing: 3 lift cards, 1 superset, 1
// cardio (index 4), 3 core cards (indices 5-7) -- 8 cards total.
function buildState(now) {
  let state = defaultState(new Date(now));
  state = ensureWeek(state, new Date(now));
  state = startSession(state, 3, now);
  return state;
}

// Writes a patch onto whichever live session `activeSlot` has open.
function withLive(state, patch) {
  return {
    ...state,
    lives: { ...state.lives, [state.activeSlot]: { ...activeLive(state), ...patch } },
  };
}

function withCardIndex(state, cardIndex) {
  return withLive(state, { cardIndex });
}

function withCardioCard(state, patch) {
  return withLive(state, {
    cards: activeLive(state).cards.map((c, i) => (i === 4 ? { ...c, ...patch } : c)),
  });
}

function chipClass(html, machine) {
  const match = new RegExp(`class="([^"]*)" data-machine="${machine}"`).exec(html);
  return match ? match[1] : null;
}

test('renderSession: cardio card (not started) shows four machine chips, treadmill on, 20:00, Start', () => {
  const now = Date.now();
  const state = withCardIndex(buildState(now), 4);
  const html = renderSession(state, {});

  assert.ok(html.includes('Cardio · 5 of 8'));
  assert.equal(chipClass(html, 'treadmill'), 'chip on');
  assert.equal(chipClass(html, 'bike'), 'chip');
  assert.equal(chipClass(html, 'elliptical'), 'chip');
  assert.equal(chipClass(html, 'stairs'), 'chip');

  assert.ok(html.includes('20:00'));
  assert.ok(html.includes('Start'));
  // `Done` ships in the markup but `hidden`, so the 1s tick can reveal it
  // with `patchCardioClock` instead of re-rendering the screen.
  assert.ok(html.includes('data-done hidden'));
});

test('renderSession: cardio card 5 min in shows 15:00, Pause, and a Done control', () => {
  const now = Date.now();
  const state = withCardioCard(withCardIndex(buildState(now), 4), {
    cardioStartedAt: now - 5 * 60000,
  });
  const html = renderSession(state, {});

  assert.ok(html.includes('15:00'));
  assert.ok(html.includes('Pause'));
  assert.ok(html.includes('data-done'));
  assert.ok(!html.includes('data-done hidden'));
});

test('renderSession: a core card with seconds rows renders a chip ending in " s"', () => {
  const now = Date.now();
  const base = buildState(now);

  let secondsCardIndex = null;
  for (let i = 5; i <= 7; i++) {
    if (activeLive(base).cards[i].rows.some((r) => r.unit === 'seconds')) {
      secondsCardIndex = i;
      break;
    }
  }
  assert.notEqual(secondsCardIndex, null, 'expected at least one seconds-based core card in slot 3');

  const state = withCardIndex(base, secondsCardIndex);
  const html = renderSession(state, {});

  const chipMatch = />(\d+ s)</.exec(html);
  assert.ok(chipMatch, 'expected a chip reading "<n> s"');
});

test('renderSession: past the last card renders the Done screen with Back to home and a sets total', () => {
  const now = Date.now();
  const base = buildState(now);
  const state = withCardIndex(base, activeLive(base).cards.length);
  const html = renderSession(state, {});

  assert.ok(html.includes('Back to home'));
  assert.ok(/<span class="tile-unit">sets?<\/span>/.test(html), 'a set-count tile');
});

// ---------------------------------------------------------------------------
// Top bar: a quiet "‹ Week" back control plus (for a live card) the
// progress strip text, now rendered once by session.js instead of inside
// the card itself.
// ---------------------------------------------------------------------------

test('renderSession: a live lift card shows a "‹ Week" back control and the progress strip exactly once', () => {
  const now = Date.now();
  const state = withCardIndex(buildState(now), 0);
  const html = renderSession(state, {});

  assert.ok(html.includes('data-nav="home"'));
  assert.ok(html.includes('&lsaquo; Week'));

  const stripCount = (html.match(/Chest \+ Triceps · 1 of 8/g) || []).length;
  assert.equal(stripCount, 1);
});

test('renderSession: the cardio card\'s progress strip also appears exactly once, via the top bar', () => {
  const now = Date.now();
  const state = withCardIndex(buildState(now), 4);
  const html = renderSession(state, {});

  const stripCount = (html.match(/Cardio · 5 of 8/g) || []).length;
  assert.equal(stripCount, 1);
});

test('renderSession: the Done screen also shows the "‹ Week" back control', () => {
  const now = Date.now();
  const base = buildState(now);
  const state = withCardIndex(base, activeLive(base).cards.length);
  const html = renderSession(state, {});

  assert.ok(html.includes('data-nav="home"'));
});

test('summaryFromLive: two checked bench rows at 175x5 gives sets 2 and lbMoved 1750', () => {
  const live = {
    id: 's1',
    startedAt: 1000,
    pairingId: 'chest-triceps',
    cardIndex: 1,
    cards: [
      {
        type: 'lift',
        skipped: false,
        exerciseIds: ['barbell-bench-press'],
        rows: [
          { checked: true, weight: 175, reps: 5 },
          { checked: true, weight: 175, reps: 5 },
          { checked: false, weight: 175, reps: 5 },
        ],
      },
    ],
  };
  const summary = summaryFromLive(live, 2000);

  assert.equal(summary.sets, 2);
  assert.equal(summary.lbMoved, 1750);
});

// ---------------------------------------------------------------------------
// patchCardioClock: the 1s tick updates the clock in place (same reason as
// patchRest -- a whole-screen re-render restarts figures and drops taps).
// ---------------------------------------------------------------------------

function fakePatchRoot(map) {
  const root = {
    querySelector(sel) {
      return map[sel] || null;
    },
    querySelectorAll(sel) {
      return map[sel] ? [map[sel]] : [];
    },
  };
  Object.defineProperty(root, 'innerHTML', {
    get() {
      return '';
    },
    set() {
      throw new Error('patchCardioClock must not write innerHTML');
    },
  });
  return root;
}

test('patchCardioClock: writes the countdown and keeps Done hidden before five minutes, never innerHTML', () => {
  const now = Date.now();
  const card = { type: 'cardio', machine: 'treadmill', cardioStartedAt: now - 60000, cardioElapsedMs: 0, cardioDone: false };

  const clock = { textContent: 'stale' };
  const done = { hidden: false };
  const root = fakePatchRoot({ '.cardio-clock': clock, '[data-done]': done });

  patchCardioClock(root, card, now);

  assert.equal(clock.textContent, '19:00');
  assert.equal(done.hidden, true);
});

test('patchCardioClock: past five minutes reveals Done without a re-render', () => {
  const now = Date.now();
  const card = { type: 'cardio', machine: 'treadmill', cardioStartedAt: now - 6 * 60000, cardioElapsedMs: 0, cardioDone: false };

  const clock = { textContent: 'stale' };
  const done = { hidden: true };
  const root = fakePatchRoot({ '.cardio-clock': clock, '[data-done]': done });

  patchCardioClock(root, card, now);

  assert.equal(clock.textContent, '14:00');
  assert.equal(done.hidden, false);
});

test('patchCardioClock: at zero writes 0:00 and reveals Done', () => {
  const now = Date.now();
  const card = { type: 'cardio', machine: 'treadmill', cardioStartedAt: null, cardioElapsedMs: 20 * 60000, cardioDone: false };

  const clock = { textContent: 'stale' };
  const done = { hidden: true };
  const root = fakePatchRoot({ '.cardio-clock': clock, '[data-done]': done });

  patchCardioClock(root, card, now);

  assert.equal(clock.textContent, '0:00');
  assert.equal(done.hidden, false);
});

// ---------------------------------------------------------------------------
// Finding 31: the cardio card dropped the card grammar five cards into the
// session -- a 22px head where every other card's name is 34px, no tag
// line, no well, no last-time line.
// ---------------------------------------------------------------------------

test('renderSession: the cardio card uses the same header block as a lift card', () => {
  const now = Date.now();
  const state = withCardIndex(buildState(now), 4);
  const html = renderSession(state, {});

  assert.ok(html.includes('<h1 class="card-name">Cardio</h1>'));
  assert.ok(html.includes('<div class="card-tag">20 min &middot; Treadmill</div>'));
  assert.ok(html.includes('class="card-last"'));
  assert.ok(html.includes('class="clock-well"'), 'the clock sits in the card grammar\'s well');
  // The clock itself is still the patch handle for the 1s tick.
  assert.ok(html.includes('class="cardio-clock"'));
});

test('renderSession: the cardio tag line follows the machine picker', () => {
  const now = Date.now();
  const state = withCardioCard(withCardIndex(buildState(now), 4), { machine: 'bike' });
  const html = renderSession(state, {});
  assert.ok(html.includes('20 min &middot; Bike'));
});

test('renderSession: cardio shows First time with no logged cardio, and the last one after', () => {
  const now = Date.now();
  const base = withCardIndex(buildState(now), 4);
  assert.ok(renderSession(base, {}).includes('First time'));

  const withHistory = {
    ...base,
    sessions: [
      { id: 's1', cardio: { machine: 'bike', minutes: 15 } },
      { id: 's2', cardio: null },
    ],
  };
  assert.ok(renderSession(withHistory, {}).includes('Last time Bike · 15 min'));
});
