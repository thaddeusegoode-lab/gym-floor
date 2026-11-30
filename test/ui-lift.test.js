import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultState } from '../src/schema.js';
import { ensureWeek } from '../src/week.js';
import { startSession, checkRow, activeLive } from '../src/session.js';
import { remaining, format } from '../src/timer.js';
import {
  renderLiftCard,
  checkAction,
  primaryAction,
  skipAction,
  patchRest,
  revealStepperRow,
} from '../src/ui/lift.js';

// Slot 3 is the "chest-triceps" pairing: 3 lift cards (bench, incline,
// fly), 1 superset (triceps pushdown A / skull crusher B), 1 cardio, 3
// core cards -- 8 cards total. live.cards[0] is the bench card,
// live.cards[3] is the superset, live.cards[5] is the first core card.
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

function classesForRow(html, rowIndex) {
  const match = new RegExp(`class="([^"]*)" data-row="${rowIndex}"`).exec(html);
  return match ? match[1] : null;
}

test('renderLiftCard: bench (lift) card shows name, progress strip, rows, last time, percent line, and controls', () => {
  const now = Date.now();
  const state = buildState(now);
  const card = activeLive(state).cards[0];
  const html = renderLiftCard(state, card, { now });

  assert.ok(html.includes('Barbell Bench Press'));
  // Progress strip ("1 of 8") moved to the session top bar (session.js) --
  // renderLiftCard no longer carries it directly.

  // Scoped to the chip: since finding 7 each check button also names the
  // set it toggles ("Set 1 — 175 lb × 5"), so the bare string appears twice
  // per row.
  const rowCount = (html.match(/data-nudge="\d+">175 lb × 5</g) || []).length;
  assert.equal(rowCount, 4);

  assert.ok(html.includes('First time'));
  assert.ok(html.includes('175 lb is 85% of your 205 lb max'));
  assert.ok(html.includes('Adjust'));
  assert.ok(html.includes('Skip exercise'));
  assert.ok(html.includes('Done set'));

  // Row 0 is the active row (nothing checked yet).
  assert.equal(classesForRow(html, 0), 'row active');
});

test('renderLiftCard: checking a row marks it checked and advances the active row', () => {
  const now = Date.now();
  const state = buildState(now);
  const afterCheck = checkRow(state, 0, 0, now);
  const card = activeLive(afterCheck).cards[0];

  // Rendered a full second after the check, past the pop/flash window, so
  // this reads the plain checked/active classes rather than the animation
  // classes covered separately below.
  const html = renderLiftCard(afterCheck, card, { now: now + 1000 });
  assert.equal(classesForRow(html, 0), 'row checked');
  assert.equal(classesForRow(html, 1), 'row active');
});

test('renderLiftCard: bench card reads "Next exercise" once every row is checked', () => {
  const now = Date.now();
  let state = buildState(now);
  for (let i = 0; i < 4; i++) {
    state = checkRow(state, 0, i, now);
  }
  const card = activeLive(state).cards[0];
  const html = renderLiftCard(state, card, { now });

  assert.ok(html.includes('Next exercise'));
  assert.ok(!html.includes('Done set'));
});

test('renderLiftCard: a row with a future restEndsAt renders the rest bar', () => {
  const now = Date.now();
  const state = buildState(now);
  const restState = withLive(state, {
    cards: activeLive(state).cards.map((c, i) =>
      i === 0
        ? { ...c, rows: c.rows.map((r, ri) => (ri === 0 ? { ...r, restEndsAt: now + 60000 } : r)) }
        : c
    ),
  });
  const card = activeLive(restState).cards[0];
  const html = renderLiftCard(restState, card, { now });

  assert.ok(html.includes('class="rest"'));
  assert.equal(format(remaining(now + 60000, now)), '1:00');
  assert.ok(html.includes('1:00'));
});

test('renderLiftCard: superset card labels rows 1A..3B', () => {
  const now = Date.now();
  const state = buildState(now);
  const card = activeLive(state).cards[3];
  const html = renderLiftCard(state, card, { now });

  assert.ok(html.includes('>1A<'));
  assert.ok(html.includes('>3B<'));
  // "Superset" lived in the progress strip, now rendered by session.js's
  // top bar instead of here -- see ui-session.test.js.
});

test('renderLiftCard: superset figure and pill track the active half (A, then B)', () => {
  const now = Date.now();
  const state = buildState(now);

  // Before any check, the active row is 1A -> figure/pill show A.
  const beforeHtml = renderLiftCard(state, activeLive(state).cards[3], { now });
  assert.ok(beforeHtml.includes('<span class="on">A '));

  // After checking 1A, the active row is 1B -> figure/pill show B.
  const afterA = checkRow(state, 3, 0, now);
  const card = activeLive(afterA).cards[3];
  const html = renderLiftCard(afterA, card, { now });

  assert.ok(html.includes('/0060.webp')); // barbell-skull-crusher's figure id
  assert.ok(html.includes('<span class="on">B '));
});

test('checkAction: checking a row closes an open stepper on another row', () => {
  const now = Date.now();
  let state = buildState(now);
  state = { ...state, ui: { ...(state.ui || {}), stepper: { cardIndex: 0, rowIndex: 0 } } };
  const card = activeLive(state).cards[0];
  const htmlBefore = renderLiftCard(state, card, { now });
  assert.ok(htmlBefore.includes('class="stepper"'));

  const next = checkAction(state, 1, now);
  const nextCard = activeLive(next).cards[0];
  const htmlAfter = renderLiftCard(next, nextCard, { now });
  assert.ok(!htmlAfter.includes('class="stepper"'));
});

test('primaryAction: checking the active row via "Done set" closes an open stepper', () => {
  const now = Date.now();
  let state = buildState(now);
  state = { ...state, ui: { ...(state.ui || {}), stepper: { cardIndex: 0, rowIndex: 0 } } };
  const card = activeLive(state).cards[0];
  const htmlBefore = renderLiftCard(state, card, { now });
  assert.ok(htmlBefore.includes('class="stepper"'));

  const next = primaryAction(state, now);
  const nextCard = activeLive(next).cards[0];
  const htmlAfter = renderLiftCard(next, nextCard, { now });
  assert.ok(!htmlAfter.includes('class="stepper"'));
});

test('primaryAction: advancing past a done card closes an open stepper', () => {
  const now = Date.now();
  let state = buildState(now);
  for (let i = 0; i < 4; i++) {
    state = checkRow(state, 0, i, now);
  }
  state = { ...state, ui: { ...(state.ui || {}), stepper: { cardIndex: 0, rowIndex: 3 } } };

  const next = primaryAction(state, now);
  assert.equal(activeLive(next).cardIndex, 1);
  assert.equal(next.ui.stepper, null);
});

test('skipAction: skipping an exercise closes an open stepper', () => {
  const now = Date.now();
  let state = buildState(now);
  state = { ...state, ui: { ...(state.ui || {}), stepper: { cardIndex: 0, rowIndex: 0 } } };

  const next = skipAction(state, now);
  assert.equal(activeLive(next).cardIndex, 1);
  assert.equal(next.ui.stepper, null);
});

test('renderLiftCard: an estimated max says so in the percent line; bench, set by Henry, does not', () => {
  const now = Date.now();
  const state = buildState(now);
  // Card 1 is the incline bench press -- estimated off bench (no max of
  // its own in defaultState()).
  const inclineHtml = renderLiftCard(state, activeLive(state).cards[1], { now });
  assert.ok(inclineHtml.includes('estimated'), 'an estimated max says so');

  const benchHtml = renderLiftCard(state, activeLive(state).cards[0], { now });
  assert.ok(!benchHtml.includes('estimated'), 'bench, set by Henry, does not say estimated');
  assert.ok(benchHtml.includes('175 lb is 85% of your 205 lb max'), 'the "set by you" phrasing is unchanged');
});

test('renderLiftCard: core card has no Adjust, no percent line, and a reps/seconds chip', () => {
  const now = Date.now();
  const state = buildState(now);
  const card = activeLive(state).cards[5];
  const html = renderLiftCard(state, card, { now });

  assert.ok(!html.includes('Adjust'));
  assert.ok(!html.includes('% of your'));
  assert.ok(/\d+ s</.test(html) || /\d+ reps</.test(html));
});

// ---------------------------------------------------------------------------
// patchRest: the 1s tick updates the rest bar in place instead of
// re-rendering the whole screen (which restarted the figure and snapped
// `<details class="howto">` shut every second).
// ---------------------------------------------------------------------------

// A root whose `innerHTML` setter throws, so a patch that re-renders fails
// loudly, and whose querySelector hands back the stub elements it is asked
// for.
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
      throw new Error('patchRest must not write innerHTML');
    },
  });
  return root;
}

function withRest(state, cardIndex, rowIndex, restEndsAt) {
  return withLive(state, {
      cards: activeLive(state).cards.map((c, ci) =>
        ci !== cardIndex
          ? c
          : {
              ...c,
              rows: c.rows.map((r, ri) =>
                ri === rowIndex ? { ...r, checked: true, checkedAt: 0, restEndsAt } : r
              ),
            }
    ),
  });
}

test('renderLiftCard: a rest bar carries data-rest=<rowIndex> and a .rest-time span for patching', () => {
  const now = Date.now();
  const state = withRest(buildState(now), 0, 0, now + 60000);
  const html = renderLiftCard(state, activeLive(state).cards[0], { now });

  assert.ok(html.includes('data-rest="0"'), 'rest bar should be keyed to its row index');
  assert.ok(html.includes('class="rest-time"'), 'the remaining-time span needs its own class');
});

test('patchRest: writes the formatted remaining time and the fill width percent, never innerHTML', () => {
  const now = Date.now();
  const state = withRest(buildState(now), 0, 0, now + 60000);
  const card = activeLive(state).cards[0];

  const fill = { style: {} };
  const label = { textContent: 'stale' };
  const root = fakePatchRoot({
    '[data-rest="0"] .rest-fill': fill,
    '[data-rest="0"] .rest-time': label,
  });

  patchRest(root, card, now);

  assert.equal(label.textContent, '1:00 rest');
  assert.equal(fill.style.width, '67%');
});

test('patchRest: at zero writes 0:00 and a 0% fill', () => {
  const now = Date.now();
  const state = withRest(buildState(now), 0, 0, now - 1);
  const card = activeLive(state).cards[0];

  const fill = { style: {} };
  const label = { textContent: 'stale' };
  const root = fakePatchRoot({
    '[data-rest="0"] .rest-fill': fill,
    '[data-rest="0"] .rest-time': label,
  });

  patchRest(root, card, now);

  assert.equal(label.textContent, '0:00 rest');
  assert.equal(fill.style.width, '0%');
});

test('patchRest: a row with no rendered rest bar is simply skipped', () => {
  const now = Date.now();
  const state = withRest(buildState(now), 0, 0, now + 30000);
  const card = activeLive(state).cards[0];
  const root = fakePatchRoot({});

  assert.doesNotThrow(() => patchRest(root, card, now));
});

// ---------------------------------------------------------------------------
// Check-circle pop + row-flash: a row checked within the last 800ms gets
// the animation classes; re-renders after that window render plain.
// ---------------------------------------------------------------------------

function withCheckedAt(state, cardIndex, rowIndex, checkedAt) {
  return withLive(state, {
      cards: activeLive(state).cards.map((c, ci) =>
        ci !== cardIndex
          ? c
          : {
              ...c,
              rows: c.rows.map((r, ri) => (ri === rowIndex ? { ...r, checked: true, checkedAt } : r)),
            }
    ),
  });
}

test('renderLiftCard: a row checked 100ms ago renders the check-pop and row-flash classes', () => {
  const now = Date.now();
  const state = withCheckedAt(buildState(now), 0, 0, now - 100);
  const html = renderLiftCard(state, activeLive(state).cards[0], { now });

  assert.equal(classesForRow(html, 0), 'row checked flash');
  assert.ok(html.includes('class="check pop" data-check="0"'));
});

test('renderLiftCard: a row checked 5s ago renders neither check-pop nor row-flash', () => {
  const now = Date.now();
  const state = withCheckedAt(buildState(now), 0, 0, now - 5000);
  const html = renderLiftCard(state, activeLive(state).cards[0], { now });

  assert.equal(classesForRow(html, 0), 'row checked');
  assert.ok(html.includes('class="check" data-check="0"'));
});

// ---------------------------------------------------------------------------
// Finding 7: checked state was carried by fill colour alone, and the glyph
// sat in the DOM of *every* row with `color: transparent` -- so an unchecked
// set announced "tick". Finding 16: the rest bar had no name and no live
// region, and the only end-of-rest signal was a 200ms buzz.
// ---------------------------------------------------------------------------

test('renderLiftCard: a check button carries its pressed state and names the set', () => {
  const now = Date.now();
  const state = buildState(now);
  const html = renderLiftCard(state, activeLive(state).cards[0], { now });

  assert.ok(html.includes('data-check="0" aria-pressed="false" aria-label="Set 1 — 175 lb × 5"'));
  const checks = html.match(/data-check="\d+" aria-pressed="(?:true|false)"/g) || [];
  assert.equal(checks.length, 4, 'every set row reports its state');
});

test('renderLiftCard: the tick is only in the DOM of a row that is actually checked', () => {
  const now = Date.now();
  const state = buildState(now);

  const before = renderLiftCard(state, activeLive(state).cards[0], { now });
  assert.ok(!before.includes('✓'), 'an unchecked card has no tick to announce');

  const after = checkRow(state, 0, 0, now);
  const html = renderLiftCard(after, activeLive(after).cards[0], { now: now + 1000 });
  assert.equal((html.match(/✓/g) || []).length, 1);
  assert.ok(html.includes('aria-pressed="true"'));
});

test('renderLiftCard: a superset check names its own half', () => {
  const now = Date.now();
  const state = buildState(now);
  const html = renderLiftCard(state, activeLive(state).cards[3], { now });
  assert.match(html, /aria-label="1A — [^"]+"/);
});

test('renderLiftCard: the rest bar is a named timer that does not announce every second', () => {
  const now = Date.now();
  const state = withRest(buildState(now), 0, 0, now + 60000);
  const html = renderLiftCard(state, activeLive(state).cards[0], { now });

  assert.ok(html.includes('role="timer"'));
  assert.ok(html.includes('aria-label="Rest"'));
  assert.ok(html.includes('aria-live="off"'), 'a per-second countdown must not be a live region');
});

// ---------------------------------------------------------------------------
// F1 (P0): the card's one primary was at the bottom of the *document*, not
// the screen -- a ~260px scroll on arrival at every card. It is a sticky
// band now, and the stepper (F3) opens inside the row it belongs to rather
// than ~100px below the fold.
// ---------------------------------------------------------------------------

// The slice of `html` from a row's `data-row` attribute to the first `</div>`
// that follows -- i.e. the row's own box, since the stepper is its only
// element child that closes a div.
function rowBox(html, rowIndex) {
  const attr = html.indexOf(`data-row="${rowIndex}"`);
  assert.notEqual(attr, -1, `expected a row ${rowIndex}`);
  const start = html.lastIndexOf('<div', attr);
  return html.slice(start, html.indexOf('</div>', attr));
}

test('renderLiftCard: the primary, Skip exercise, and Restart exercise sit in one sticky band', () => {
  const now = Date.now();
  const state = buildState(now);
  const html = renderLiftCard(state, activeLive(state).cards[0], { now });

  // 1.4.0: Skip exercise and Restart exercise share one line inside
  // `.quiet-links`, next to the band's primary button, so the band's
  // height does not grow with the new control.
  assert.match(
    html,
    /<div class="card-primary">\s*<button[^>]*data-primary>[^<]*<\/button>\s*<div class="quiet-links">\s*<button[^>]*data-skip>Skip exercise<\/button>\s*<span class="dot"[^>]*>[^<]*<\/span>\s*<button[^>]*data-twotap="restart-exercise">Restart exercise<\/button>\s*<\/div>\s*<\/div>/,
    'the primary and its two quiet links belong to one band'
  );
  assert.equal((html.match(/class="card-primary"/g) || []).length, 1, 'one band per card');
});

test('renderLiftCard: armed shows the confirm label on Restart exercise', () => {
  const now = Date.now();
  let state = buildState(now);
  state = { ...state, ui: { twotap: { id: 'restart-exercise', at: now } } };
  const html = renderLiftCard(state, activeLive(state).cards[0], { now });
  assert.match(
    html,
    /class="two-tap armed" data-twotap="restart-exercise">Tap again to restart</
  );
});

test('renderLiftCard: an open stepper renders inside the row it belongs to', () => {
  const now = Date.now();
  let state = buildState(now);
  state = { ...state, ui: { ...(state.ui || {}), stepper: { cardIndex: 0, rowIndex: 1 } } };
  const html = renderLiftCard(state, activeLive(state).cards[0], { now });

  assert.ok(
    rowBox(html, 1).includes('class="stepper"'),
    'the stepper opens within the row box, not as a sibling below it'
  );
  assert.ok(rowBox(html, 1).includes('stepper-open'), 'the row says its stepper is open');
  assert.ok(!rowBox(html, 0).includes('class="stepper"'), 'only the tapped row opens one');
});

test('revealStepperRow: scrolls the row whose stepper just opened into view', () => {
  const calls = [];
  const row = { scrollIntoView: (opts) => calls.push(opts) };
  const root = {
    querySelector: (sel) =>
      sel === '.row.stepper-open[data-row="2"]' ? row : null,
  };

  assert.equal(revealStepperRow(root, 2), true);
  assert.deepEqual(calls, [{ block: 'nearest' }], 'the nearest scroll, never a page jump');

  // Closing the stepper (no open row in the DOM) scrolls nothing.
  assert.equal(revealStepperRow(root, 3), false);
  assert.equal(calls.length, 1);
});

// ---------------------------------------------------------------------------
// F11 (P1): `Done set` never said which set it would log, and with the
// rows off screen (F1) the only cue was the `.row.active` tint you could
// not see.
// ---------------------------------------------------------------------------

test('renderLiftCard: the primary names the set it will log', () => {
  const now = Date.now();
  const state = buildState(now);
  const bench = () => activeLive(state).cards[0];

  assert.match(renderLiftCard(state, bench(), { now }), /data-primary>Done set 1 of 4</);

  const after = checkRow(state, 0, 0, now);
  assert.match(
    renderLiftCard(after, activeLive(after).cards[0], { now }),
    /data-primary>Done set 2 of 4</
  );
});

test('renderLiftCard: a superset primary names the round and the half', () => {
  const now = Date.now();
  const state = buildState(now);
  // 3 rounds of two exercises: rows 1A 1B 2A 2B 3A 3B.
  assert.match(renderLiftCard(state, activeLive(state).cards[3], { now }), /data-primary>Done 1A of 3</);

  const after = checkRow(state, 3, 0, now);
  assert.match(
    renderLiftCard(after, activeLive(after).cards[3], { now }),
    /data-primary>Done 1B of 3</
  );
});

test('renderLiftCard: a core card counts its sets the same way', () => {
  const now = Date.now();
  const state = buildState(now);
  assert.match(renderLiftCard(state, activeLive(state).cards[5], { now }), /data-primary>Done set 1 of 3</);
});

test('renderLiftCard: the last set still hands over to Next exercise', () => {
  const now = Date.now();
  let state = buildState(now);
  for (let i = 0; i < 4; i++) {
    state = checkRow(state, 0, i, now);
  }
  const html = renderLiftCard(state, activeLive(state).cards[0], { now });
  assert.match(html, /data-primary>Next exercise</);
  assert.ok(!html.includes('Done set'));
});

// ---------------------------------------------------------------------------
// F15 (P2): every row kept its own `restEndsAt`, so two quick checks left
// two amber countdowns stacked with nothing marking which rest was the
// current one. Only the most recently checked row shows its bar.
// ---------------------------------------------------------------------------

test('renderLiftCard: two rows resting shows only the most recently checked one', () => {
  const now = Date.now();
  let state = checkRow(buildState(now), 0, 0, now - 20000);
  state = checkRow(state, 0, 1, now - 5000);
  const html = renderLiftCard(state, activeLive(state).cards[0], { now });

  const bars = html.match(/data-rest="(\d+)"/g) || [];
  assert.deepEqual(bars, ['data-rest="1"'], 'one bar, on the row just checked');
});

test('renderLiftCard: an expired rest leaves the earlier row with the bar', () => {
  const now = Date.now();
  // Row 0 checked 10s ago (80s left); row 1 checked 100s ago (expired).
  let state = checkRow(buildState(now), 0, 1, now - 100000);
  state = checkRow(state, 0, 0, now - 10000);
  const html = renderLiftCard(state, activeLive(state).cards[0], { now });

  const bars = html.match(/data-rest="(\d+)"/g) || [];
  assert.deepEqual(bars, ['data-rest="0"']);
});

// ---------------------------------------------------------------------------
// F17 (P2): four unlabelled glyphs (`-5 +5 - +`) with no field names and
// no accessible names at all. The max sheet does it properly with Reps /
// Weight rows; the in-session stepper at least names what each glyph does.
// ---------------------------------------------------------------------------

test('renderLiftCard: every stepper button names its field and its step', () => {
  const now = Date.now();
  let state = buildState(now);
  state = { ...state, ui: { ...(state.ui || {}), stepper: { cardIndex: 0, rowIndex: 0 } } };
  const html = renderLiftCard(state, activeLive(state).cards[0], { now });

  assert.ok(html.includes('aria-label="Weight −5 lb"'));
  assert.ok(html.includes('aria-label="Weight +5 lb"'));
  assert.ok(html.includes('aria-label="Reps −1"'));
  assert.ok(html.includes('aria-label="Reps +1"'));
});

test('renderLiftCard: a seconds core row names its unit, and has no weight buttons', () => {
  const now = Date.now();
  let state = buildState(now);
  state = { ...state, ui: { ...(state.ui || {}), stepper: { cardIndex: 5, rowIndex: 0 } } };
  const html = renderLiftCard(state, activeLive(state).cards[5], { now });

  assert.ok(html.includes('aria-label="Seconds −1"'));
  assert.ok(html.includes('aria-label="Seconds +1"'));
  assert.ok(!html.includes('data-field="weight"'), 'bodyweight has no weight to step');
});

// ---------------------------------------------------------------------------
// F25 (P2): two taps on a check inside ~50ms silently un-logged the set --
// `aria-pressed="false"`, no rest bar, nothing said. The toggle is right;
// a repeat inside the existing 800ms pop window is not a toggle.
// ---------------------------------------------------------------------------

test('checkAction: a second tap inside the pop window is ignored, not an un-log', () => {
  const now = Date.now();
  const state = buildState(now);

  const checked = checkAction(state, 0, now);
  assert.equal(activeLive(checked).cards[0].rows[0].checked, true);

  const doubleTapped = checkAction(checked, 0, now + 40);
  assert.equal(activeLive(doubleTapped).cards[0].rows[0].checked, true, 'still logged');
  assert.equal(doubleTapped, checked, 'and nothing changed at all');
});

test('checkAction: a deliberate un-check past the window still works', () => {
  const now = Date.now();
  const checked = checkAction(buildState(now), 0, now);

  const unchecked = checkAction(checked, 0, now + 1000);
  assert.equal(activeLive(unchecked).cards[0].rows[0].checked, false);
});
