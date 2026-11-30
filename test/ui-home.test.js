import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultState } from '../src/schema.js';
import { ensureWeek } from '../src/week.js';
import { renderHome, slotTapAction } from '../src/ui/home.js';
import {
  startSession,
  checkRow,
  finishSession,
  summaryFromSession,
} from '../src/session.js';

// Builds a default state anchored to Nov 27 2026 (week 2026-W48, 4 rec + 3
// extra slots), with slots 0-2 (the first three rec slots) marked done.
function buildState({ live = null, lives = null, activeSlot } = {}) {
  let state = defaultState();
  state = ensureWeek(state, new Date(2026, 10, 27));
  // `live: { slotIndex: n }` is shorthand for "slot n in progress and open".
  const liveMap = lives || (live ? { [live.slotIndex]: live } : {});
  state = {
    ...state,
    week: {
      ...state.week,
      slots: state.week.slots.map((slot, i) =>
        i < 3 ? { ...slot, doneSessionId: 'x' } : slot
      ),
    },
    lives: liveMap,
    activeSlot: activeSlot !== undefined ? activeSlot : live ? live.slotIndex : null,
  };
  return state;
}

test('renderHome: shows the week number and done count', () => {
  const html = renderHome(buildState());
  assert.ok(html.includes('WEEK'));
  assert.ok(html.includes('WEEK 48'));
  assert.ok(html.includes('3 OF 4 RECOMMENDED'));
});

test('renderHome: RECOMMENDED appears before EXTRA', () => {
  const html = renderHome(buildState());
  // The status line reads "n OF m RECOMMENDED", so the label this test is
  // about is the second occurrence.
  const recIndex = html.indexOf('RECOMMENDED', html.indexOf('RECOMMENDED') + 1);
  const extraIndex = html.indexOf('EXTRA', recIndex);
  assert.notEqual(recIndex, -1);
  assert.notEqual(extraIndex, -1);
  assert.ok(recIndex < extraIndex);
});

test('renderHome: exactly one Start button, on the fourth (next-up) row', () => {
  const html = renderHome(buildState());
  // Counted by the primary's own class: the list is status-only now, so
  // this is the one real <button> the list contains.
  const startCount = (html.match(/class="btn-primary start-btn"/g) || []).length;
  assert.equal(startCount, 1);

  // Slot 3 (the 4th rec slot, n=4) is the only undone rec slot -> nextUp.
  const listHtml = html.slice(html.indexOf('week-list'));
  const nextIdx = listHtml.indexOf('class="row next"');
  assert.notEqual(nextIdx, -1);
  const startIdx = listHtml.indexOf('btn-primary start-btn', nextIdx);
  assert.notEqual(startIdx, -1, 'the next row should contain the Start button directly');
  assert.ok(listHtml.slice(nextIdx, startIdx + 80).includes('data-slot="3"'));
});

test('renderHome: no more muted Edit week / Maxes / History links -- the bottom tab bar replaces them -- but Week resets Monday. stays', () => {
  const html = renderHome(buildState());
  assert.ok(!html.includes('week-links'));
  assert.ok(!html.includes('Edit week'));
  assert.ok(html.includes('Week resets Monday.'));
});

test('renderHome: with a live session, shows Resume and not Start', () => {
  const html = renderHome(buildState({ live: { slotIndex: 3 } }));
  assert.ok(html.includes('Resume'));
  assert.ok(!html.includes('Start'));
});

test('renderHome: with no done slots, shows 0 OF 4 RECOMMENDED', () => {
  let state = defaultState();
  state = ensureWeek(state, new Date(2026, 10, 27));
  const html = renderHome(state);
  assert.ok(html.includes('0 OF 4 RECOMMENDED'));
});

// ---------------------------------------------------------------------------
// Orchestrator ruling (2026-11-29): the strip is restored as Home's one
// picker; the list below is status-only. That satisfies finding 11 (one
// picker, not two) while keeping Henry's "jump to any of the seven" strip.
// Finding 12: the strip's own accent border is gone -- `next` is `--text`
// on the number plus a `--border-strong` edge; Start stays the only red.
// Finding 14: a locked card is `--ground`/`--border`/`--muted`, not opacity,
// and says why.
// ---------------------------------------------------------------------------

function cardFor(html, slotIndex) {
  // Try to find a card with data-slot first (for non-done cards)
  let re = new RegExp(
    `<button type="button" class="([^"]*)" data-slot="${slotIndex}"([^>]*)>([\\s\\S]*?)<\\/button>`
  );
  let m = re.exec(html);

  // If not found, look for a card without data-slot by workout number (for done cards)
  if (!m) {
    const stripHtml = html.slice(html.indexOf('week-strip'), html.indexOf('week-list'));
    // Find all wk-card buttons
    const allCards = stripHtml.match(/<button type="button" class="wk-card[^"]*"[^>]*>[\s\S]*?<\/button>/g) || [];
    // The slotIndex is the nth card (0-indexed)
    if (allCards[slotIndex]) {
      const cardFull = allCards[slotIndex];
      // Extract class
      const classMatch = cardFull.match(/class="([^"]*)"/);
      const className = classMatch ? classMatch[1] : '';
      // Extract everything after class attribute until the closing >
      const attrsMatch = cardFull.match(/class="[^"]*"([^>]*)>/);
      const attrs = attrsMatch ? attrsMatch[1] : '';
      // Extract inner HTML: everything between the opening > and closing </button>
      const innerStart = cardFull.indexOf('>') + 1;
      const innerEnd = cardFull.lastIndexOf('</button>');
      const inner = cardFull.substring(innerStart, innerEnd);
      m = [cardFull, className, attrs, inner];
    }
  }

  assert.ok(m, `expected a wk-card button for slot ${slotIndex}`);
  return { full: m[0], className: m[1], attrs: m[2], inner: m[3] };
}

test('renderHome: the strip has seven wk-card buttons, one per workout', () => {
  const html = renderHome(buildState());
  const stripHtml = html.slice(html.indexOf('week-strip'), html.indexOf('week-list'));
  const cards = stripHtml.match(/<button type="button" class="wk-card[^"]*"/g) || [];
  assert.equal(cards.length, 7);
});

test('renderHome: strip container has role="group" and aria-label="Workouts"', () => {
  const html = renderHome(buildState());
  assert.ok(html.includes('class="week-strip" role="group" aria-label="Workouts"'));
});

test('renderHome: the next-up card carries --text on the number, no accent border', () => {
  const html = renderHome(buildState());
  // Slot 3 (n=4) is the only undone rec slot -> nextUp.
  const card = cardFor(html, 3);
  assert.ok(card.className.split(' ').includes('next'), `expected a next class: ${card.className}`);
  assert.ok(!card.className.includes('accent'), 'the card itself carries no accent class');
  assert.ok(!html.includes('wk-card next accent'));
});

test('renderHome: done cards carry the done class and a check', () => {
  const html = renderHome(buildState());
  // Slots 0-2 (n=1-3) are the done rec slots.
  for (const slotIndex of [0, 1, 2]) {
    const card = cardFor(html, slotIndex);
    assert.ok(card.className.split(' ').includes('done'), `slot ${slotIndex}: ${card.className}`);
    assert.ok(card.inner.includes('&#10003;'), `slot ${slotIndex} should show a check`);
  }
});

test('renderHome: undone extra cards carry an EXTRA tag', () => {
  const html = renderHome(buildState());
  // Slots 4-6 are the undone extra slots.
  for (const slotIndex of [4, 5, 6]) {
    const card = cardFor(html, slotIndex);
    assert.ok(card.inner.includes('EXTRA'), `slot ${slotIndex} should carry EXTRA: ${card.inner}`);
  }
});

test('renderHome: a session in progress locks nothing -- every not-done card stays tappable', () => {
  const html = renderHome(buildState({ live: { slotIndex: 3 } }));

  const liveCard = cardFor(html, 3);
  assert.ok(liveCard.className.split(' ').includes('live'), `slot 3: ${liveCard.className}`);
  assert.ok(liveCard.inner.includes('Resume'));
  assert.ok(!liveCard.attrs.includes('aria-disabled'));

  // Slots 0-2 are done: still not controls, for their own reason.
  for (const slotIndex of [0, 1, 2]) {
    const card = cardFor(html, slotIndex);
    assert.ok(card.className.split(' ').includes('done'), `slot ${slotIndex}: ${card.className}`);
    assert.ok(card.attrs.includes('aria-disabled="true"'), `slot ${slotIndex} should be aria-disabled`);
    assert.ok(card.inner.includes('&#10003;'), `slot ${slotIndex} should show a check`);
  }

  // Slots 4-6 are undone extras: open while slot 3 is mid-workout.
  for (const slotIndex of [4, 5, 6]) {
    const card = cardFor(html, slotIndex);
    assert.ok(!card.className.includes('locked'), `slot ${slotIndex}: ${card.className}`);
    assert.ok(!card.attrs.includes('aria-disabled'), `slot ${slotIndex} must stay tappable`);
    assert.ok(card.full.includes(`data-slot="${slotIndex}"`), `slot ${slotIndex} needs data-slot`);
    assert.ok(!card.inner.includes('In another workout'));
  }

  assert.ok(!html.includes('In another workout'));
  assert.ok(!html.includes('locked'));
});

test('renderHome: Start is the only accent mark on Home (finding 12)', () => {
  const html = renderHome(buildState());
  // The card's "next" rule is neutral (`--text` + `--border-strong`); only
  // .btn-primary carries --accent, and there is exactly one.
  assert.equal((html.match(/class="btn-primary start-btn"/g) || []).length, 1);
  assert.ok(!html.includes('wk-card next accent'));
});

test('renderHome: exactly one btn-primary on Home', () => {
  const html = renderHome(buildState());
  assert.equal((html.match(/btn-primary/g) || []).length, 1);
});

test('renderHome: no week-rail in the output', () => {
  const html = renderHome(buildState());
  assert.ok(!html.includes('week-rail'));
  assert.ok(!html.includes('rail-seg'));
});

// ---------------------------------------------------------------------------
// F6 (P1): the rows were the biggest, most thumb-natural targets on the
// screen -- 34px numbers, full width, directly under a row of the same
// shape that *is* the primary -- and they did nothing at all. 1.2.0 made
// them status-only to answer "which workout" once; the audit's verdict is
// that the shape lies either way, so they act again (the strip's action,
// `slotTapAction`) and carry a chevron to say so. A done row is still not
// a control: it has nothing to do.
// ---------------------------------------------------------------------------

test('renderHome: a not-done row is a real button on its slot; a done row is not a control', () => {
  const html = renderHome(buildState({ live: { slotIndex: 3 } }));
  const listHtml = html.slice(html.indexOf('week-list'), html.indexOf('week-foot'));

  // Slots 0-2 are done, 3 is live (and the primary row), 4-6 are extras.
  for (const slotIndex of [4, 5, 6]) {
    const re = new RegExp(`<button type="button" class="row"[^>]*data-slot="${slotIndex}"`);
    assert.match(listHtml, re, `row for slot ${slotIndex} should act`);
  }

  const doneRows = listHtml.match(/<div class="row done"[^>]*>/g) || [];
  assert.equal(doneRows.length, 3, 'three done rows');
  for (const tag of doneRows) {
    assert.ok(!tag.includes('data-slot'), `a done row has nothing to do: ${tag}`);
  }

  assert.ok(listHtml.includes('class="chevron"'), 'the affordance is honest');
});

test('renderHome: a row tap and its strip card tap are the same action', () => {
  const state = buildState();
  const html = renderHome(state);
  const listHtml = html.slice(html.indexOf('week-list'), html.indexOf('week-foot'));

  const rowMatch = /<button type="button" class="row"[^>]*data-slot="(\d+)"/.exec(listHtml);
  assert.ok(rowMatch, 'expected at least one acting row');
  const slotIndex = Number(rowMatch[1]);

  // `bindHome` delegates on [data-slot], so a row goes through exactly
  // what the strip card goes through.
  const next = slotTapAction(state, slotIndex, Date.now());
  assert.notEqual(next, null);
  assert.equal(next.activeSlot, slotIndex);
});

// ---------------------------------------------------------------------------
// F7 (P1): with two live slots, both strip cards said `Resume` but only the
// primary row had the button, and a live card looked identical to an
// untouched one. F6 gives the second workout its row back; this line says
// there is a second one to look for.
// ---------------------------------------------------------------------------

test('renderHome: two workouts in progress are counted once, in the headline area', () => {
  const html = renderHome(buildState({ lives: { 3: { slotIndex: 3 }, 5: { slotIndex: 5 } }, activeSlot: null }));

  assert.ok(html.includes('2 workouts in progress'));
  const headIndex = html.indexOf('This week');
  assert.ok(
    html.indexOf('2 workouts in progress') > headIndex &&
      html.indexOf('2 workouts in progress') < html.indexOf('week-strip'),
    'it belongs with the headline, above the picker'
  );
});

test('renderHome: one workout in progress says nothing extra', () => {
  const html = renderHome(buildState({ live: { slotIndex: 3 } }));
  assert.ok(!html.includes('workouts in progress'));
});

test('renderHome: with no live session, the list shows done checks and no lock language', () => {
  const html = renderHome(buildState());
  const listHtml = html.slice(html.indexOf('week-list'), html.indexOf('week-foot'));
  assert.ok(!listHtml.includes('aria-disabled'));
  assert.ok(!listHtml.includes('In another workout'));
  assert.ok(!listHtml.includes('in progress'));
});

test('slotTapAction: a tap on another slot starts it and keeps the first in progress', () => {
  const state = buildState({ live: { slotIndex: 3, cards: [], cardIndex: 2 } });

  const next = slotTapAction(state, 5, Date.now());
  assert.notEqual(next, null, 'slot 5 is tappable while slot 3 is in progress');
  assert.equal(next.activeSlot, 5);
  assert.deepEqual(Object.keys(next.lives).sort(), ['3', '5']);
  assert.equal(next.lives[3].cardIndex, 2, 'slot 3 keeps the card it was on');

  // A done slot is still refused, for its own reason.
  assert.equal(slotTapAction(state, 0, Date.now()), null, 'a done slot has no action');
});

test('slotTapAction: the live slot resumes -- same state, and the caller navigates', () => {
  const state = buildState({ live: { slotIndex: 3 } });
  const next = slotTapAction(state, 3, Date.now());
  assert.notEqual(next, null, 'the live slot is tappable to resume');
  assert.equal(next.lives[3], state.lives[3], 'resuming does not rebuild the session');
});

test('slotTapAction: with nothing live, a tap starts that slot', () => {
  const state = buildState();
  const next = slotTapAction(state, 5, Date.now());
  assert.notEqual(next, null);
  assert.equal(next.activeSlot, 5);
  assert.equal(next.lives[5].slotIndex, 5);
  assert.ok(next.lives[5].cards.length > 0);
});

test('renderHome: a slot with an unknown pairingId renders instead of throwing', () => {
  const state = defaultState(new Date(2026, 10, 30));
  const broken = {
    ...state,
    week: {
      key: '2026-W49',
      slots: state.week.slots.map((slot, i) =>
        i === 0 ? { ...slot, pairingId: 'legs-and-vibes' } : slot
      ),
    },
  };

  let html;
  assert.doesNotThrow(() => {
    html = renderHome(broken, {});
  });
  assert.ok(html.includes('?'), 'the unknown pairing renders a ? placeholder');
});

test('renderHome: done cards have no data-slot and aria-disabled, slotTapAction(state, doneSlot) returns null', () => {
  const state = buildState(); // slots 0-2 done
  const html = renderHome(state);
  const stripHtml = html.slice(html.indexOf('week-strip'), html.indexOf('week-list'));

  // Find done card by looking for one without data-slot="0" but with the done class
  // The done card for slot 0 should have the done class and no data-slot
  assert.ok(stripHtml.includes('class="wk-card done"'), 'expected at least one wk-card with done class');

  // Check that there's no data-slot="0" in a done wk-card button
  // A done card button should look like: <button type="button" class="wk-card done"
  // (not containing data-slot="0" in that button element)
  const doneCardRegex = /<button type="button" class="wk-card done"[^>]*aria-disabled="true"[^>]*>/;
  assert.ok(doneCardRegex.test(stripHtml), 'done card should have aria-disabled="true"');

  // slotTapAction(state, 0) returns null
  const result = slotTapAction(state, 0, Date.now());
  assert.equal(result, null, 'tapping a done slot should return null');
});

test('renderHome: row status shows checks for done rows and Resume for the live row', () => {
  const state = buildState({ live: { slotIndex: 3 } }); // slots 0-2 done, slot 3 live
  const html = renderHome(state);
  const listHtml = html.slice(html.indexOf('week-list'), html.indexOf('week-foot'));

  // Should NOT contain "in progress" or "In another workout" in list (strip has "In another workout" on locked cards)
  assert.ok(!listHtml.includes('in progress'), 'list should not contain "in progress"');

  // Should contain at least one check (for done rows) and one Resume (for live row)
  assert.ok(listHtml.includes('&#10003;'), 'list should contain at least one check for done rows');
  assert.ok(listHtml.includes('Resume'), 'list should contain Resume button for live row');
});

test('renderHome: done cards never carry data-slot, even when another session is live', () => {
  const state = buildState({ live: { slotIndex: 3 } }); // slots 0-2 done, slot 3 live
  const html = renderHome(state);
  const stripHtml = html.slice(html.indexOf('week-strip'), html.indexOf('week-list'));

  // Cards 0-2 (done) should have no data-slot
  for (const slotIndex of [0, 1, 2]) {
    const hasDataSlot = stripHtml.includes(`data-slot="${slotIndex}"`);
    assert.ok(!hasDataSlot, `done card slot ${slotIndex} should not have data-slot even with another session live`);
  }

  // Cards 0-2 (done) should have aria-disabled="true" and done class
  for (const slotIndex of [0, 1, 2]) {
    const card = cardFor(html, slotIndex);
    assert.ok(card.className.includes('done'), `card ${slotIndex} should have done class`);
    assert.ok(card.attrs.includes('aria-disabled="true"'), `card ${slotIndex} should have aria-disabled`);
  }

  // Card 3 (live) should have data-slot="3" and live class
  const liveCard = cardFor(html, 3);
  assert.ok(liveCard.className.split(' ').includes('live'), `live card should have live class: ${liveCard.className}`);
  assert.ok(stripHtml.includes('data-slot="3"'), 'live card should have data-slot="3"');
});

test('renderHome: all-done state renders with no next cards, no btn-primary, no errors', () => {
  let state = defaultState();
  state = ensureWeek(state, new Date(2026, 10, 27));
  state = {
    ...state,
    week: {
      ...state.week,
      slots: state.week.slots.map((slot) => ({ ...slot, doneSessionId: 'x' })),
    },
  };

  let html;
  assert.doesNotThrow(() => {
    html = renderHome(state);
  }, 'all-done state should not throw');

  // No next cards
  assert.ok(!html.includes('class="wk-card next'), 'all-done: no next cards');
  // No btn-primary
  assert.equal((html.match(/btn-primary/g) || []).length, 0, 'all-done: no btn-primary');
  // List still renders with 7 rows with checks
  const listHtml = html.slice(html.indexOf('week-list'), html.indexOf('week-foot'));
  const checkCount = (listHtml.match(/&#10003;/g) || []).length;
  assert.equal(checkCount, 7, 'all-done: list should have 7 checks (one per row)');
});

test('isCardInView: exported function tests both left and right edges', async () => {
  // Need to import the function
  const { isCardInView } = await import('../src/ui/home.js');

  // Test 1: card fully inside
  const result1 = isCardInView(
    { offsetLeft: 50, offsetWidth: 100 },
    { scrollLeft: 10, clientWidth: 200 }
  );
  assert.equal(result1, true, 'card fully inside should return true');

  // Test 2: right edge cut off
  const result2 = isCardInView(
    { offsetLeft: 150, offsetWidth: 100 },
    { scrollLeft: 10, clientWidth: 200 }
  );
  assert.equal(result2, false, 'card with right edge cut off should return false');

  // Test 3: left edge cut off
  const result3 = isCardInView(
    { offsetLeft: 10, offsetWidth: 100 },
    { scrollLeft: 50, clientWidth: 200 }
  );
  assert.equal(result3, false, 'card with left edge cut off should return false');
});

// ---------------------------------------------------------------------------
// 1.2.0: several workouts can be in progress at once. Each says `Resume`;
// exactly one row carries Home's single accent button.
// ---------------------------------------------------------------------------

test('renderHome: two in-progress slots show two Resume tags and one btn-primary', () => {
  const html = renderHome(
    buildState({
      lives: {
        4: { slotIndex: 4, cardIndex: 1, cards: [] },
        5: { slotIndex: 5, cardIndex: 3, cards: [] },
      },
      activeSlot: null,
    })
  );

  const stripHtml = html.slice(html.indexOf('week-strip'), html.indexOf('week-list'));
  const listHtml = html.slice(html.indexOf('week-list'), html.indexOf('week-foot'));

  assert.equal((stripHtml.match(/wk-resume/g) || []).length, 2, 'both strip cards say Resume');
  assert.equal((html.match(/btn-primary/g) || []).length, 1, 'still one accent on Home');

  // Slot 4 comes first in orderedWeek order, so it carries the primary and
  // slot 5 carries a Resume tag in the list.
  assert.ok(listHtml.includes('data-slot="4"'), 'slot 4 hosts the primary');
  assert.ok(/class="btn-primary start-btn"[^>]*>Resume</.test(listHtml), 'the primary reads Resume');
  assert.equal(
    (listHtml.match(/wk-resume/g) || []).length,
    1,
    'slot 5 says Resume as a status; slot 4 says it on the button'
  );
});

test('renderHome: the open slot takes the primary even when an earlier slot is in progress', () => {
  const html = renderHome(
    buildState({
      lives: {
        4: { slotIndex: 4, cardIndex: 1, cards: [] },
        5: { slotIndex: 5, cardIndex: 3, cards: [] },
      },
      activeSlot: 5,
    })
  );

  const listHtml = html.slice(html.indexOf('week-list'), html.indexOf('week-foot'));
  const primary = /<button type="button" class="btn-primary start-btn" data-slot="(\d+)"/.exec(listHtml);
  assert.ok(primary, 'expected one primary');
  assert.equal(primary[1], '5');
  assert.equal((html.match(/btn-primary/g) || []).length, 1);
});

test('renderHome: three in-progress slots, none open -- three Resume tags on the strip', () => {
  const html = renderHome(
    buildState({
      lives: {
        3: { slotIndex: 3, cardIndex: 0, cards: [] },
        4: { slotIndex: 4, cardIndex: 0, cards: [] },
        6: { slotIndex: 6, cardIndex: 0, cards: [] },
      },
      activeSlot: null,
    })
  );
  const stripHtml = html.slice(html.indexOf('week-strip'), html.indexOf('week-list'));
  assert.equal((stripHtml.match(/wk-resume/g) || []).length, 3);
  assert.equal((html.match(/btn-primary/g) || []).length, 1);
});

test('renderHome: with nothing in progress the primary reads Start, on nextUp', () => {
  const html = renderHome(buildState());
  const listHtml = html.slice(html.indexOf('week-list'), html.indexOf('week-foot'));
  assert.ok(/class="btn-primary start-btn" data-slot="3"[^>]*>Start</.test(listHtml));
  assert.ok(!html.includes('wk-resume'));
});

// ---------------------------------------------------------------------------
// The lock is gone from the source, not just from the render.
// ---------------------------------------------------------------------------

test('no `locked` state or "In another workout" copy survives in the UI source', async () => {
  const { readFileSync, readdirSync } = await import('node:fs');
  const path = (await import('node:path')).default;
  const uiDir = path.join(import.meta.dirname, '../src/ui');

  const files = readdirSync(uiDir).filter((f) => f.endsWith('.js') || f === 'app.css');
  assert.ok(files.includes('app.css'));
  assert.ok(files.includes('home.js'));

  // Comments may still explain what was removed; code may not use it.
  const stripComments = (text) =>
    text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  for (const file of files) {
    const code = stripComments(readFileSync(path.join(uiDir, file), 'utf8'));
    assert.ok(!code.includes('locked'), `${file} still carries a locked state`);
    assert.ok(!code.includes('In another workout'), `${file} still carries the lock copy`);
  }
});

// ---------------------------------------------------------------------------
// F4 (P0): a session saved as partial vanished from Home. The slot shows a
// muted `Partial` tag on its strip card and its row, stays tappable (the
// tap starts a fresh session), and the recommended counter is unchanged --
// a partial is not a done workout.
// ---------------------------------------------------------------------------

// A partial session record for `slotIndex`, dated inside week 2026-W48.
function partialSession(slotIndex, id = 'p1') {
  const at = new Date(2026, 10, 27, 12).getTime();
  return {
    id,
    startedAt: at,
    endedAt: at + 900000,
    pairingId: 'chest-triceps',
    slotIndex,
    status: 'partial',
    cards: [],
    sets: [],
    cardio: { machine: 'treadmill', minutes: 0 },
  };
}

function withSessions(state, sessions) {
  return { ...state, sessions };
}

test('renderHome: a slot whose last session this week was partial says so, on the card and the row', () => {
  const state = withSessions(buildState(), [partialSession(4)]);
  const html = renderHome(state);
  const stripHtml = html.slice(html.indexOf('week-strip'), html.indexOf('week-list'));
  const listHtml = html.slice(html.indexOf('week-list'), html.indexOf('week-foot'));

  assert.ok(stripHtml.includes('wk-partial'), 'the strip card carries the partial tag');
  assert.ok(listHtml.includes('wk-partial'), 'so does the row');
  assert.equal((html.match(/Partial</g) || []).length, 2, 'said once per place, not more');
  assert.ok(html.includes(`data-slot="4"`), 'and the slot stays tappable');
  assert.ok(html.includes('3 OF 4 RECOMMENDED'), 'a partial is not a done workout');
});

test('renderHome: a partial slot is still startable -- the tap builds a fresh session', () => {
  const state = withSessions(buildState(), [partialSession(4)]);
  const next = slotTapAction(state, 4, Date.now());
  assert.notEqual(next, null);
  assert.equal(next.activeSlot, 4);
  assert.ok(next.lives[4], 'a new session waits on the slot');
});

test('renderHome: in progress beats partial -- one fact per card', () => {
  const state = withSessions(buildState({ live: { slotIndex: 4 } }), [partialSession(4)]);
  const html = renderHome(state);
  assert.ok(!html.includes('wk-partial'), 'a workout in progress says Resume, not Partial');
  assert.ok(html.includes('Resume'));
});

test('renderHome: a done slot never reads partial, whatever it logged earlier', () => {
  const state = withSessions(buildState(), [partialSession(0)]);
  const html = renderHome(state);
  assert.ok(!html.includes('wk-partial'), 'slot 0 is done this week');
});

test('renderHome: the Done screen\'s "Saved as partial" leads back to a Home that says so', () => {
  const now = new Date(2026, 10, 27, 12).getTime();
  let state = defaultState();
  state = ensureWeek(state, new Date(now));
  state = startSession(state, 4, now);
  state = checkRow(state, 0, 0, now);
  // What `Back to home` leaves behind: the session closed as partial, the
  // live session gone, nothing marked done.
  state = finishSession(state, now + 900000);

  assert.equal(state.sessions.at(-1).status, 'partial');
  assert.equal(summaryFromSession(state.sessions.at(-1)).status, 'partial');

  const html = renderHome(state);
  assert.ok(html.includes('wk-partial'), 'Home carries the partial through');
  assert.ok(html.includes('data-slot="4"'), 'and the workout is still reachable');
});

// ---------------------------------------------------------------------------
// Reset week (1.4.0)
// ---------------------------------------------------------------------------

test('renderHome: shows the quiet "Reset week" two-tap once the week has something to reset', () => {
  const html = renderHome(buildState());
  assert.match(html, /data-twotap="reset-week">Reset week</);
});

test('renderHome: armed shows the confirm label', () => {
  let state = buildState();
  state = { ...state, ui: { twotap: { id: 'reset-week', at: Date.now() } } };
  const html = renderHome(state);
  assert.match(html, /class="two-tap armed" data-twotap="reset-week">Tap again to reset the week</);
});

test('renderHome: not shown on a week nothing has touched yet (no done slot, nothing in progress)', () => {
  let state = defaultState();
  state = ensureWeek(state, new Date(2026, 10, 27));
  const html = renderHome(state);
  assert.ok(!html.includes('data-twotap="reset-week"'), 'first run: nothing to reset');
});
