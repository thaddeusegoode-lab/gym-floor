import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultState } from '../src/schema.js';
import { ensureWeek } from '../src/week.js';
import { renderHome, slotTapAction } from '../src/ui/home.js';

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

test('renderHome: with a live session, the live card resumes and every other card is locked', () => {
  const html = renderHome(buildState({ live: { slotIndex: 3 } }));

  const liveCard = cardFor(html, 3);
  assert.ok(liveCard.className.split(' ').includes('live'), `slot 3: ${liveCard.className}`);
  assert.ok(liveCard.inner.includes('Resume'));
  assert.ok(!liveCard.attrs.includes('aria-disabled'));

  // Slots 0-2 are done cards; they should show the check even when locked
  for (const slotIndex of [0, 1, 2]) {
    const card = cardFor(html, slotIndex);
    assert.ok(card.className.split(' ').includes('locked'), `slot ${slotIndex}: ${card.className}`);
    assert.ok(card.className.split(' ').includes('done'), `slot ${slotIndex}: ${card.className}`);
    assert.ok(card.attrs.includes('aria-disabled="true"'), `slot ${slotIndex} should be aria-disabled`);
    assert.ok(card.inner.includes('&#10003;'), `slot ${slotIndex} should show a check, not locked reason`);
  }

  // Slots 4-6 are undone, non-rec (extra) cards; they should show "In another workout"
  for (const slotIndex of [4, 5, 6]) {
    const card = cardFor(html, slotIndex);
    assert.ok(card.className.split(' ').includes('locked'), `slot ${slotIndex}: ${card.className}`);
    assert.ok(card.attrs.includes('aria-disabled="true"'), `slot ${slotIndex} should be aria-disabled`);
    assert.ok(card.inner.includes('In another workout'), `slot ${slotIndex} should say why it is locked`);
  }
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
// Finding 1 (P0, kept): with a session live, a list-row tap used to call
// startSession, which returns the state unchanged, then navigated to
// `session` anyway -- so tapping workout 6 opened workout 4's session with
// no message. Now the list has no taps at all -- the strip above is the
// only picker, and it is the one that enforces the lock (tested above).
// ---------------------------------------------------------------------------

test('renderHome: list rows are status-only -- no data-slot, and none is a <button>', () => {
  const html = renderHome(buildState({ live: { slotIndex: 3 } }));
  const listHtml = html.slice(html.indexOf('week-list'), html.indexOf('week-foot'));

  const rowOpenTags = listHtml.match(/<div class="row[^"]*">/g) || [];
  assert.equal(rowOpenTags.length, 7, `expected seven row divs, found ${rowOpenTags.length}`);
  for (const tag of rowOpenTags) {
    assert.ok(!tag.includes('data-slot'), `a row div should carry no data-slot: ${tag}`);
  }
  assert.ok(!/<button[^>]*class="row/.test(listHtml), 'no row should be a <button>');
});

test('renderHome: with no live session, the list shows done checks and no lock language', () => {
  const html = renderHome(buildState());
  const listHtml = html.slice(html.indexOf('week-list'), html.indexOf('week-foot'));
  assert.ok(!listHtml.includes('aria-disabled'));
  assert.ok(!listHtml.includes('In another workout'));
  assert.ok(!listHtml.includes('in progress'));
});

test('slotTapAction: with a session live, a tap on any other slot is refused', () => {
  const state = buildState({ live: { slotIndex: 3 } });
  for (const slotIndex of [0, 4, 5, 6]) {
    assert.equal(
      slotTapAction(state, slotIndex, Date.now()),
      null,
      `slot ${slotIndex} must not transition while slot 3 is live`
    );
  }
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

test('renderHome: row status wording removes "in progress" and only shows checks for done rows, Resume for live row', () => {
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
