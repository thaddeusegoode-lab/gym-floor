import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultState } from '../src/schema.js';
import { ensureWeek } from '../src/week.js';
import { renderHome } from '../src/ui/home.js';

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
  const startCount = html.split('Start').length - 1;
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
