import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultState } from '../src/schema.js';
import { ensureWeek } from '../src/week.js';
import { renderHome, slotTapAction } from '../src/ui/home.js';

// Builds a default state anchored to Nov 27 2026 (week 2026-W48, 4 rec + 3
// extra slots), with slots 0-2 (the first three rec slots) marked done.
function buildState({ live = null } = {}) {
  let state = defaultState();
  state = ensureWeek(state, new Date(2026, 10, 27));
  state = {
    ...state,
    week: {
      ...state.week,
      slots: state.week.slots.map((slot, i) =>
        i < 3 ? { ...slot, doneSessionId: 'x' } : slot
      ),
    },
    live,
  };
  return state;
}

test('renderHome: shows the week number and done count', () => {
  const html = renderHome(buildState());
  assert.ok(html.includes('WEEK'));
  assert.ok(html.includes('WEEK 48'));
  assert.ok(html.includes('3 OF 4 DONE'));
});

test('renderHome: RECOMMENDED appears before EXTRA', () => {
  const html = renderHome(buildState());
  const recIndex = html.indexOf('RECOMMENDED');
  // Searched from recIndex: week-strip cards for extra-tier slots also
  // contain the literal text "EXTRA" and sit earlier in the markup (the
  // strip precedes week-list), so a plain indexOf would find one of those
  // instead of the EXTRA label this test is actually about.
  const extraIndex = html.indexOf('EXTRA', recIndex);
  assert.notEqual(recIndex, -1);
  assert.notEqual(extraIndex, -1);
  assert.ok(recIndex < extraIndex);
});

test('renderHome: exactly one Start button, inside the fourth row', () => {
  const html = renderHome(buildState());
  // Counted by the primary's own class rather than by the word: since
  // finding 9 the rows are buttons, so every openable row names its action
  // in an aria-label too -- "exactly one Start" is about the one 64px slab.
  const startCount = (html.match(/class="btn-primary start-btn"/g) || []).length;
  assert.equal(startCount, 1);

  // Slot 3 (the 4th rec slot, n=4) is the only undone rec slot -> nextUp.
  // Scoped to week-list (not week-strip, which also carries data-slot
  // attributes for the same slot indices).
  const listStart = html.indexOf('week-list');
  const fourthRowStart = html.indexOf('data-slot="3"', listStart);
  const nextRowStart = html.indexOf('data-slot="4"', listStart);
  assert.notEqual(fourthRowStart, -1);
  assert.notEqual(nextRowStart, -1);
  assert.ok(nextRowStart > fourthRowStart);

  const fourthRowHtml = html.slice(fourthRowStart, nextRowStart);
  assert.ok(fourthRowHtml.includes('Start'));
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

test('renderHome: with no done slots, shows 0 OF 4 DONE', () => {
  let state = defaultState();
  state = ensureWeek(state, new Date(2026, 10, 27));
  const html = renderHome(state);
  assert.ok(html.includes('0 OF 4 DONE'));
});

test('renderHome: week-strip has role="list" and exactly seven wk-card buttons each with data-slot', () => {
  const html = renderHome(buildState());
  const stripIndex = html.indexOf('week-strip');
  assert.notEqual(stripIndex, -1);
  assert.ok(html.includes('class="week-strip" role="list"'));

  const cardMatches = html.match(/<button[^>]*class="[^"]*\bwk-card\b[^"]*"[^>]*>/g) || [];
  assert.equal(cardMatches.length, 7);
  for (const card of cardMatches) {
    assert.ok(/data-slot="\d+"/.test(card), `card missing data-slot: ${card}`);
  }
});

test('renderHome: the wk-card for nextUp has class "next"', () => {
  const html = renderHome(buildState());
  const cardMatches = html.match(/<button[^>]*class="[^"]*\bwk-card\b[^"]*"[^>]*data-slot="3"[^>]*>/g) || [];
  assert.equal(cardMatches.length, 1);
  assert.ok(/class="[^"]*\bnext\b[^"]*"/.test(cardMatches[0]));
});

test('renderHome: done wk-cards have class "done" and contain the check glyph used by the rows', () => {
  const html = renderHome(buildState());
  const cardMatches = html.match(/<button[^>]*class="[^"]*\bwk-card\b[^"]*"[^>]*data-slot="0"[^>]*>[\s\S]*?<\/button>/) || [];
  assert.ok(cardMatches[0], 'expected a wk-card for slot 0');
  const cardHtml = cardMatches[0];
  assert.ok(/class="[^"]*\bdone\b[^"]*"/.test(cardHtml));
  assert.ok(cardHtml.includes('&#10003;'));
});

test('renderHome: extra-tier wk-cards contain EXTRA', () => {
  const html = renderHome(buildState());
  const cardMatches = html.match(/<button[^>]*class="[^"]*\bwk-card\b[^"]*"[^>]*data-slot="4"[^>]*>[\s\S]*?<\/button>/) || [];
  assert.ok(cardMatches[0], 'expected a wk-card for slot 4 (extra tier)');
  assert.ok(cardMatches[0].includes('EXTRA'));
});

test('renderHome: with state.live on slot 3, the slot-3 card is "live" with Resume, and the other six are "locked" with aria-disabled', () => {
  const html = renderHome(buildState({ live: { slotIndex: 3 } }));
  const allCards = html.match(/<button[^>]*class="[^"]*\bwk-card\b[^"]*"[^>]*>[\s\S]*?<\/button>/g) || [];
  assert.equal(allCards.length, 7);

  const liveCards = allCards.filter((card) => /data-slot="3"/.test(card));
  assert.equal(liveCards.length, 1);
  assert.ok(/class="[^"]*\blive\b[^"]*"/.test(liveCards[0]));
  assert.ok(liveCards[0].includes('Resume'));

  const otherCards = allCards.filter((card) => !/data-slot="3"/.test(card));
  assert.equal(otherCards.length, 6);
  for (const card of otherCards) {
    assert.ok(/class="[^"]*\blocked\b[^"]*"/.test(card), `missing locked class: ${card}`);
    assert.ok(card.includes('aria-disabled="true"'), `missing aria-disabled: ${card}`);
  }
});

// ---------------------------------------------------------------------------
// Finding 1 (P0): with a session live, a list-row tap called startSession,
// which returns the state unchanged, and then navigated to `session` anyway
// -- so tapping workout 6 opened workout 4's session with no message. The
// week strip blocked the same tap; the list did not.
// ---------------------------------------------------------------------------

function rowsFrom(html) {
  const listStart = html.indexOf('week-list');
  assert.notEqual(listStart, -1);
  return html.slice(listStart).match(/<(?:button|div)[^>]*class="row[^"]*"[^>]*>[\s\S]*?<\/(?:button|div)>/g) || [];
}

function rowForSlot(html, slotIndex) {
  const rows = rowsFrom(html).filter((row) => row.includes(`data-slot="${slotIndex}"`));
  assert.equal(rows.length, 1, `expected exactly one list row for slot ${slotIndex}`);
  return rows[0];
}

test('renderHome: with a live session, every other openable row is locked and aria-disabled', () => {
  const html = renderHome(buildState({ live: { slotIndex: 3 } }));

  // Slot 3 is live: its row keeps the primary, now reading Resume.
  const liveRow = rowForSlot(html, 3);
  assert.ok(/class="row next"/.test(liveRow), `the live row stays the active one: ${liveRow}`);
  assert.ok(liveRow.includes('Resume'));
  assert.ok(!liveRow.includes('aria-disabled'));

  // Slots 4-6 are the undone extra slots: openable normally, locked now.
  for (const slotIndex of [4, 5, 6]) {
    const row = rowForSlot(html, slotIndex);
    assert.ok(/class="row locked"/.test(row), `slot ${slotIndex} should be locked: ${row}`);
    assert.ok(row.includes('aria-disabled="true"'), `slot ${slotIndex} should be aria-disabled`);
    assert.ok(row.includes('In another workout'), `slot ${slotIndex} should say why it is locked`);
  }
});

test('renderHome: with no live session, no row is locked', () => {
  const html = renderHome(buildState());
  assert.ok(!html.includes('aria-disabled'));
  assert.ok(!html.includes('In another workout'));
  for (const slotIndex of [4, 5, 6]) {
    assert.ok(/class="row"/.test(rowForSlot(html, slotIndex)));
  }
});

test('renderHome: every row with an action is a button, and done rows are not', () => {
  const html = renderHome(buildState());
  for (const row of rowsFrom(html)) {
    const hasAction = row.includes('data-slot="');
    assert.equal(
      row.startsWith('<button'),
      hasAction,
      `a row is a button exactly when it has an action: ${row.slice(0, 120)}`
    );
  }
  // Slots 0-2 are done: no action, so no control.
  const list = html.slice(html.indexOf('week-list'));
  for (const slotIndex of [0, 1, 2]) {
    assert.ok(!list.includes(`data-slot="${slotIndex}"`), `done slot ${slotIndex} should have no action`);
  }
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
  assert.equal(next.live, state.live, 'resuming does not rebuild the live session');
});

test('slotTapAction: with nothing live, a tap starts that slot', () => {
  const state = buildState();
  const next = slotTapAction(state, 5, Date.now());
  assert.notEqual(next, null);
  assert.equal(next.live.slotIndex, 5);
  assert.ok(next.live.cards.length > 0);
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
