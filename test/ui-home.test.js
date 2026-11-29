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
  const extraIndex = html.indexOf('EXTRA');
  assert.notEqual(recIndex, -1);
  assert.notEqual(extraIndex, -1);
  assert.ok(recIndex < extraIndex);
});

test('renderHome: exactly one Start button, inside the fourth row', () => {
  const html = renderHome(buildState());
  const startCount = html.split('Start').length - 1;
  assert.equal(startCount, 1);

  // Slot 3 (the 4th rec slot, n=4) is the only undone rec slot -> nextUp.
  const fourthRowStart = html.indexOf('data-slot="3"');
  const nextRowStart = html.indexOf('data-slot="4"');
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
