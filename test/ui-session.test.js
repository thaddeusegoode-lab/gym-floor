import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultState } from '../src/schema.js';
import { ensureWeek } from '../src/week.js';
import {
  startSession,
  summaryFromLive,
  activeLive,
  checkRow,
  skipCard,
} from '../src/session.js';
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

  assert.ok(html.includes('Chest + Triceps · 5 of 8 · Cardio'));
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

test('renderSession: cardio card renders machine-chips before the cardio clock', () => {
  const now = Date.now();
  const state = withCardIndex(buildState(now), 4);
  const html = renderSession(state, {});

  // The machine chips must appear before the cardio-clock in the DOM so they
  // are not positioned directly above the sticky primary band.
  const chipsIndex = html.indexOf('class="machine-chips"');
  const clockIndex = html.indexOf('class="cardio-clock"');
  assert.ok(chipsIndex !== -1, 'machine-chips element should exist');
  assert.ok(clockIndex !== -1, 'cardio-clock element should exist');
  assert.ok(
    chipsIndex < clockIndex,
    'machine-chips should appear before cardio-clock in render order'
  );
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

  const stripCount = (html.match(/Chest \+ Triceps · 5 of 8 · Cardio/g) || []).length;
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

// ---------------------------------------------------------------------------
// Exercise strip (1.2.0). The session screen walked the eight cards in a
// fixed order; Henry wanted the scrollable header on this page too, so the
// strip under the top bar is the session's picker -- same grammar as Home's
// week strip, compact, one card per exercise, any of them tappable.
// ---------------------------------------------------------------------------

function exStrip(html) {
  const start = html.indexOf('ex-strip');
  assert.notEqual(start, -1, 'expected an ex-strip');
  const end = html.indexOf('</div>', html.indexOf('</button>', start));
  return html.slice(start, end);
}

function exCards(html) {
  return exStrip(html).match(/<button[^>]*class="ex-card[^"]*"[\s\S]*?<\/button>/g) || [];
}

function exCard(html, cardIndex) {
  const cards = exCards(html);
  const match = cards.find((c) => c.includes(`data-card="${cardIndex}"`));
  assert.ok(match, `expected an ex-card for card ${cardIndex}`);
  return match;
}

test('renderSession: the strip is a labelled group of eight ex-cards, each keyed by data-card', () => {
  const now = Date.now();
  const html = renderSession(withCardIndex(buildState(now), 0), {});

  assert.ok(html.includes('class="ex-strip" role="group" aria-label="Exercises"'));
  const cards = exCards(html);
  assert.equal(cards.length, 8);
  for (let i = 0; i < 8; i++) {
    assert.ok(cards[i].includes(`data-card="${i}"`), `card ${i} should carry data-card="${i}"`);
  }
});

test('renderSession: the strip numbers the cards 1..8 and names each one short', () => {
  const now = Date.now();
  const html = renderSession(withCardIndex(buildState(now), 0), {});

  // Slot 3 is chest-triceps: 3 lifts, 1 superset, cardio, 3 core.
  assert.ok(exCard(html, 0).includes('>1<'), 'card 1 shows its index');
  assert.ok(exCard(html, 0).includes('Barbell Bench'), 'a lift takes its first two words');
  assert.ok(!exCard(html, 0).includes('Barbell Bench Press'), 'and no more than two');
  assert.ok(exCard(html, 1).includes('Dumbbell Incline'));
  assert.ok(exCard(html, 3).includes('Superset'));
  assert.ok(exCard(html, 4).includes('Cardio'));
  assert.ok(exCard(html, 5).includes('Plank'), 'a core move takes two words too');
  assert.ok(exCard(html, 7).includes('>8<'), 'card 8 shows its index');
});

// ---------------------------------------------------------------------------
// F9 (P1): `exLabel` asked for one word of a core move's name, so the
// strip read `Side` and `Mountain` -- the noun dropped off *Side Plank*
// and *Mountain Climbers*. Lifts already get two.
// ---------------------------------------------------------------------------

test('renderSession: a core move keeps its noun in the strip', () => {
  const now = Date.now();
  const html = renderSession(withCardIndex(buildState(now), 0), {});

  assert.ok(exCard(html, 6).includes('Side Plank'), 'not just `Side`');
  assert.ok(exCard(html, 7).includes('Mountain Climbers'), 'not just `Mountain`');
});

// ---------------------------------------------------------------------------
// F10 (P1): a card with 1 of 4 sets logged was byte-identical to one never
// opened -- and working out of order is the strip's whole point. The 66px
// state slot was already reserved.
// ---------------------------------------------------------------------------

test('renderSession: a started card says how far in it is', () => {
  const now = Date.now();
  let state = checkRow(buildState(now), 0, 0, now);
  state = withCardIndex(state, 1);
  const html = renderSession(state, {});

  const card = exCard(html, 0);
  assert.ok(card.includes('ex-card started'), card);
  assert.ok(card.includes('1/4'), 'the count, in the state slot');
  assert.ok(card.includes('1 of 4 sets'), 'and in the label it is announced by');
  assert.ok(!card.includes('done'), 'started is not done');
  assert.ok(!exCard(html, 1).includes('started'), 'an untouched card says nothing');
});

test('renderSession: a started card that is also current keeps the current edge', () => {
  const now = Date.now();
  const state = withCardIndex(checkRow(buildState(now), 0, 0, now), 0);
  const card = exCard(renderSession(state, {}), 0);

  assert.ok(card.includes('current'), card);
  assert.ok(card.includes('started'));
  assert.ok(card.includes('1/4'));
});

test('renderSession: a fully checked card is done, not started', () => {
  const now = Date.now();
  let state = buildState(now);
  activeLive(state).cards[0].rows.forEach((_, ri) => {
    state = checkRow(state, 0, ri, now);
  });
  const card = exCard(renderSession(withCardIndex(state, 1), {}), 0);

  assert.ok(card.includes('ex-card done'), card);
  assert.ok(!card.includes('started'));
  assert.ok(!card.includes('4/4'), 'the check says it');
});

test('renderSession: exactly one ex-card is current, and it is the card on screen', () => {
  const now = Date.now();
  const html = renderSession(withCardIndex(buildState(now), 2), {});
  const stripHtml = exStrip(html);

  assert.equal((stripHtml.match(/ex-card current/g) || []).length, 1);
  assert.ok(exCard(html, 2).includes('ex-card current'));
  assert.ok(exCard(html, 2).includes('aria-current="step"'));
  assert.ok(!exCard(html, 1).includes('current'));
});

test('renderSession: a fully checked card reads done, a skipped one reads skipped', () => {
  const now = Date.now();
  let state = buildState(now);
  // Check every row of card 0, skip card 1, sit on card 2.
  activeLive(state).cards[0].rows.forEach((_, ri) => {
    state = checkRow(state, 0, ri, now);
  });
  state = skipCard(state, 1, now);
  state = withCardIndex(state, 2);
  const html = renderSession(state, {});

  assert.ok(exCard(html, 0).includes('ex-card done'), exCard(html, 0));
  assert.ok(exCard(html, 0).includes('&#10003;'), 'a done card shows a check');

  assert.ok(exCard(html, 1).includes('ex-card skipped'), exCard(html, 1));
  assert.ok(exCard(html, 1).includes('skipped</span>'), 'a skipped card says so');

  // Card 3 is untouched: no state at all.
  assert.ok(!exCard(html, 3).includes('done'));
  assert.ok(!exCard(html, 3).includes('skipped'));
});

test('renderSession: a half-checked card is not done', () => {
  const now = Date.now();
  let state = checkRow(buildState(now), 0, 0, now);
  state = withCardIndex(state, 1);
  assert.ok(!exCard(renderSession(state, {}), 0).includes('done'));
});

test('renderSession: the strip is still there on the Done screen, with no current card', () => {
  const now = Date.now();
  const base = buildState(now);
  const html = renderSession(withCardIndex(base, activeLive(base).cards.length), {});

  assert.equal(exCards(html).length, 8);
  assert.ok(!html.includes('ex-card current'), 'nothing is current past the last card');
  assert.ok(html.includes('Back to home'), 'it is still the Done screen');
});

// ---------------------------------------------------------------------------
// Finish workout: a quiet way out for someone who jumped around and has
// nothing left, rather than advancing past the last card.
// ---------------------------------------------------------------------------

function finishEveryCard(state, now) {
  let s = state;
  activeLive(s).cards.forEach((card, ci) => {
    s = skipCard(s, ci, now);
  });
  return s;
}

test('renderSession: no Finish workout link while any card is outstanding', () => {
  const now = Date.now();
  const html = renderSession(withCardIndex(buildState(now), 0), {});
  assert.ok(!html.includes('Finish workout'));
  assert.ok(!html.includes('data-finish'));
});

test('renderSession: Finish workout appears once every card is done or skipped', () => {
  const now = Date.now();
  const state = withCardIndex(finishEveryCard(buildState(now), now), 3);
  const html = renderSession(state, {});

  assert.ok(html.includes('Finish workout'));
  assert.ok(html.includes('data-finish'));
  // Still one accent on the screen: the link is quiet.
  assert.equal((html.match(/btn-primary/g) || []).length, 1);
  assert.ok(/class="link-block finish-link" data-finish/.test(html), 'the finish link is quiet');
});

test('renderSession: one card still outstanding keeps Finish workout away', () => {
  const now = Date.now();
  let state = finishEveryCard(buildState(now), now);
  // Un-skip card 6: the session is no longer finishable.
  state = {
    ...state,
    lives: {
      ...state.lives,
      [state.activeSlot]: {
        ...activeLive(state),
        cards: activeLive(state).cards.map((c, i) =>
          i === 6 ? { ...c, skipped: false, skippedAt: null } : c
        ),
      },
    },
  };
  assert.ok(!renderSession(withCardIndex(state, 0), {}).includes('Finish workout'));
});

test('renderSession: the Done screen carries no Finish workout link -- it is already finishing', () => {
  const now = Date.now();
  const base = finishEveryCard(buildState(now), now);
  const html = renderSession(withCardIndex(base, activeLive(base).cards.length), {});
  assert.ok(!html.includes('Finish workout'));
});

// ---------------------------------------------------------------------------
// F1 (P0): the cardio card's controls ride the same sticky band as a lift
// card's, so the primary is on screen on arrival.
// ---------------------------------------------------------------------------

test('renderSession: the cardio card keeps its controls in one sticky band', () => {
  const now = Date.now();
  const html = renderSession(withCardIndex(buildState(now), 4), {});

  const start = html.indexOf('class="card-primary"');
  assert.notEqual(start, -1, 'the cardio card needs the sticky band');
  const band = html.slice(start, html.indexOf('</div>', html.lastIndexOf('data-skip')));
  assert.ok(band.includes('data-primary'), 'Start/Pause lives in the band');
  assert.ok(band.includes('data-done'), 'so does Done');
  assert.ok(band.includes('data-skip'), 'and the quiet skip link');
  assert.equal((html.match(/class="card-primary"/g) || []).length, 1);
});

// ---------------------------------------------------------------------------
// Restart exercise / Restart cardio / Restart workout (1.4.0)
// ---------------------------------------------------------------------------

test('renderSession: the cardio card shows the quiet "Restart cardio" two-tap, next to Skip exercise', () => {
  const now = Date.now();
  const html = renderSession(withCardIndex(buildState(now), 4), {});
  assert.match(html, /class="two-tap" data-twotap="restart-exercise">Restart cardio</);
});

test('renderSession: armed shows the confirm label on Restart cardio', () => {
  const now = Date.now();
  let state = withCardIndex(buildState(now), 4);
  state = { ...state, ui: { twotap: { id: 'restart-exercise', at: now } } };
  const html = renderSession(state, {});
  assert.match(html, /class="two-tap armed" data-twotap="restart-exercise">Tap again to restart</);
});

test('renderSession: shows the small muted danger-tone "Restart workout" under the exercise strip', () => {
  const now = Date.now();
  const html = renderSession(buildState(now), {});
  const stripEnd = html.indexOf('</div>', html.indexOf('class="ex-strip"'));
  const restartIdx = html.indexOf('data-twotap="restart-workout"');
  assert.notEqual(restartIdx, -1, 'expected a Restart workout control');
  assert.ok(restartIdx > stripEnd, 'it sits under the strip, not inside it');
  assert.match(html, /class="two-tap danger" data-twotap="restart-workout">Restart workout</);
});

test('renderSession: armed shows the confirm label on Restart workout', () => {
  const now = Date.now();
  let state = buildState(now);
  state = { ...state, ui: { twotap: { id: 'restart-workout', at: now } } };
  const html = renderSession(state, {});
  assert.match(
    html,
    /class="two-tap armed danger" data-twotap="restart-workout">Tap again to restart the workout</
  );
});

// ---------------------------------------------------------------------------
// F5 (P1): once >= 5 min was banked, `Done` un-hid directly under
// `Start`/`Pause` -- two `.btn-primary` slabs, both #C9454E, both 64px
// full width, 10px apart, nothing saying which was next. The One Voice
// Rule says red is the thing to do next, and that is `Done`; the timer
// control drops to the outline family. F19: a paused timer says `Resume`.
// ---------------------------------------------------------------------------

function cardioCardAt(state, patch) {
  return withCardioCard(withCardIndex(state, 4), patch);
}

// `Done` ships in the markup `hidden` so the 1s tick can reveal it, so
// "how many reds are on screen" means the visible ones.
function visiblePrimaries(html) {
  const shown = html.replace(/<button[^>]*\shidden[^>]*>[\s\S]*?<\/button>/g, '');
  return (shown.match(/class="btn-primary"/g) || []).length;
}

test('renderSession: before five minutes the timer control is the one primary', () => {
  const now = Date.now();
  const html = renderSession(cardioCardAt(buildState(now), { cardioStartedAt: now - 60000 }), {});

  assert.equal(visiblePrimaries(html), 1, 'one red on the screen');
  assert.match(html, /class="btn-primary" data-primary>Pause</);
  assert.ok(html.includes('data-done hidden'), 'Done is not earned yet');
});

test('renderSession: once Done is earned it is the only primary and the timer goes quiet', () => {
  const now = Date.now();
  const html = renderSession(cardioCardAt(buildState(now), { cardioStartedAt: now - 6 * 60000 }), {});

  assert.match(html, /class="btn-secondary" data-primary>Pause</, 'Pause is a quiet control now');
  assert.match(html, /class="btn-primary" data-done>Done</);
  assert.equal(visiblePrimaries(html), 1, 'still one red');
});

test('renderSession: a paused cardio says Resume, not Start', () => {
  const now = Date.now();
  const paused = cardioCardAt(buildState(now), { cardioStartedAt: null, cardioElapsedMs: 120000 });
  assert.match(renderSession(paused, {}), /data-primary>Resume</);

  const untouched = cardioCardAt(buildState(now), { cardioStartedAt: null, cardioElapsedMs: 0 });
  assert.match(renderSession(untouched, {}), /data-primary>Start</);
});

test('patchCardioClock: crossing five minutes demotes the timer control in place', () => {
  const now = Date.now();
  const card = { type: 'cardio', machine: 'treadmill', cardioStartedAt: now - 6 * 60000, cardioElapsedMs: 0, cardioDone: false };

  const classes = new Set(['btn-primary']);
  const timer = {
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)),
    },
  };
  const root = fakePatchRoot({
    '.cardio-clock': { textContent: '' },
    '[data-done]': { hidden: true },
    '[data-primary]': timer,
  });

  patchCardioClock(root, card, now);

  assert.ok(!classes.has('btn-primary'), 'the timer stops being the accent');
  assert.ok(classes.has('btn-secondary'), 'and joins the outline family');
});

// ---------------------------------------------------------------------------
// F24 (P2): the top bar dropped the workout's identity on cards 5-8 --
// `Hamstrings + Glutes · 4 of 8 · Superset` became `Cardio · 5 of 8` and
// `Core · 6 of 8`, so a glance at a core card could not tell you which
// workout you were in.
// ---------------------------------------------------------------------------

test('renderSession: cardio and core cards keep the pairing in the top bar', () => {
  const now = Date.now();
  const base = buildState(now);

  assert.ok(renderSession(withCardIndex(base, 4), {}).includes('Chest + Triceps · 5 of 8 · Cardio'));
  assert.ok(renderSession(withCardIndex(base, 5), {}).includes('Chest + Triceps · 6 of 8 · Core'));
  assert.ok(renderSession(withCardIndex(base, 3), {}).includes('Chest + Triceps · 4 of 8 · Superset'));
  assert.ok(renderSession(withCardIndex(base, 0), {}).includes('Chest + Triceps · 1 of 8'));
});

// ---------------------------------------------------------------------------
// F18 (P2): a finished cardio card still showed 14:00 and offered `Start`,
// which restarted it; nothing on the card said it was done.
// ---------------------------------------------------------------------------

test('renderSession: a finished cardio card says so and stops offering the timer', () => {
  const now = Date.now();
  const html = renderSession(
    cardioCardAt(buildState(now), { cardioDone: true, cardioStartedAt: null, cardioElapsedMs: 6 * 60000 }),
    {}
  );

  assert.ok(html.includes('data-primary hidden'), 'the timer control is out of the way');
  assert.equal(visiblePrimaries(html), 1, 'and Done is the one red left');
  assert.ok(html.includes('>Done<'), 'the earned primary still moves on');
  assert.match(html, /class="clock-label">Done</, 'and the well says the cardio is done');
});

test('renderSession: the Done screen says how many exercises were skipped', () => {
  const now = Date.now();
  let state = skipCard(buildState(now), 1, now);
  state = skipCard(state, 2, now);
  state = withCardIndex(state, activeLive(state).cards.length);

  const html = renderSession(state, {});
  assert.match(html, /2 skipped/);

  const none = withCardIndex(buildState(now), activeLive(buildState(now)).cards.length);
  assert.ok(!renderSession(none, {}).includes('skipped'), 'and nothing when none were');
});
