import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_WEEK, PAIRING_IDS } from '../src/program.js';
import { defaultState } from '../src/schema.js';
import { weekKey, ensureWeek, orderedWeek, nextUp, setTier, setPairing, summary } from '../src/week.js';

// --- weekKey -----------------------------------------------------------

test('weekKey: Fri Nov 27 2026 equals Mon Nov 23 2026', () => {
  const fri = weekKey(new Date(2026, 10, 27));
  const mon = weekKey(new Date(2026, 10, 23));
  assert.equal(fri, mon);
});

test('weekKey: Fri Nov 27 2026 differs from Mon Nov 30 2026', () => {
  const fri = weekKey(new Date(2026, 10, 27));
  const nextMon = weekKey(new Date(2026, 10, 30));
  assert.notEqual(fri, nextMon);
});

test('weekKey: Sunday Nov 29 2026 23:59 equals the Nov 23 key', () => {
  const sun = weekKey(new Date(2026, 10, 29, 23, 59));
  const mon = weekKey(new Date(2026, 10, 23));
  assert.equal(sun, mon);
});

test('weekKey: Mon Dec 29 2025 equals Thu Jan 1 2026 and starts with 2026-W01', () => {
  const dec29 = weekKey(new Date(2025, 11, 29));
  const jan1 = weekKey(new Date(2026, 0, 1));
  assert.equal(dec29, jan1);
  assert.equal(dec29.startsWith('2026-W01'), true);
});

test('weekKey: format is YYYY-Www', () => {
  const key = weekKey(new Date(2026, 10, 27));
  assert.match(key, /^\d{4}-W\d{2}$/);
});

// --- ensureWeek ----------------------------------------------------------

test('ensureWeek: same key returns the same state reference unchanged', () => {
  const now = new Date(2026, 10, 27);
  const key = weekKey(now);
  const state = defaultState();
  state.week.key = key;
  state.week.slots[0].doneSessionId = 'abc';
  const result = ensureWeek(state, now);
  assert.equal(result, state);
});

test('ensureWeek: stale key nulls done flags and keeps lives', () => {
  const now = new Date(2026, 10, 27);
  const state = defaultState();
  state.week.key = 'stale-key';
  state.week.slots[0].doneSessionId = 'abc';
  state.week.slots[1].doneSessionId = 'def';
  state.lives = { 0: { pairingId: 'back-biceps', slotIndex: 0 } };
  state.activeSlot = 0;

  const result = ensureWeek(state, now);

  assert.equal(result.week.key, weekKey(now));
  for (const slot of result.week.slots) {
    assert.equal(slot.doneSessionId, null);
  }
  assert.deepEqual(result.lives, { 0: { pairingId: 'back-biceps', slotIndex: 0 } });
  assert.equal(result.activeSlot, 0);
});

test('ensureWeek: does not mutate the input state', () => {
  const now = new Date(2026, 10, 27);
  const state = defaultState();
  state.week.key = 'stale-key';
  state.week.slots[0].doneSessionId = 'abc';
  const before = JSON.parse(JSON.stringify(state));

  ensureWeek(state, now);

  assert.deepEqual(state, before);
});

// --- orderedWeek -----------------------------------------------------------

test('orderedWeek: numbers rec 1-4 and extra 5-7 on DEFAULT_WEEK', () => {
  const slots = DEFAULT_WEEK.map((s) => ({ ...s, doneSessionId: null }));
  const ordered = orderedWeek(slots);

  assert.equal(ordered.length, 7);
  // rec slots are indices 0-3, extra slots are indices 4-6 in DEFAULT_WEEK
  assert.deepEqual(
    ordered.map((o) => o.n),
    [1, 2, 3, 4, 5, 6, 7]
  );
  assert.deepEqual(
    ordered.slice(0, 4).map((o) => o.tier),
    ['rec', 'rec', 'rec', 'rec']
  );
  assert.deepEqual(
    ordered.slice(4).map((o) => o.tier),
    ['extra', 'extra', 'extra']
  );
  assert.deepEqual(
    ordered.map((o) => o.slotIndex),
    [0, 1, 2, 3, 4, 5, 6]
  );
  for (const o of ordered) {
    assert.equal(o.pairing.id, o.pairingId);
    assert.equal(o.done, false);
  }
});

test('orderedWeek: done reflects doneSessionId', () => {
  const slots = DEFAULT_WEEK.map((s) => ({ ...s, doneSessionId: null }));
  slots[0] = { ...slots[0], doneSessionId: 'session-1' };
  const ordered = orderedWeek(slots);
  assert.equal(ordered[0].done, true);
  assert.equal(ordered[1].done, false);
});

test('orderedWeek: after setTier(slot 4, "rec") has five rec and summary reports total 5', () => {
  const state = defaultState();
  const next = setTier(state, 4, 'rec');
  const ordered = orderedWeek(next.week.slots);
  const recCount = ordered.filter((o) => o.tier === 'rec').length;
  assert.equal(recCount, 5);
  const sum = summary(next.week.slots);
  assert.equal(sum.total, 5);
});

// --- nextUp -----------------------------------------------------------

test('nextUp: first rec slot with no doneSessionId', () => {
  const slots = DEFAULT_WEEK.map((s) => ({ ...s, doneSessionId: null }));
  assert.equal(nextUp(slots), 0);
});

test('nextUp: skips done rec slots', () => {
  const slots = DEFAULT_WEEK.map((s) => ({ ...s, doneSessionId: null }));
  slots[0] = { ...slots[0], doneSessionId: 'session-1' };
  slots[1] = { ...slots[1], doneSessionId: 'session-2' };
  assert.equal(nextUp(slots), 2);
});

test('nextUp: falls through to first undone extra when all rec done', () => {
  const slots = DEFAULT_WEEK.map((s) => ({ ...s, doneSessionId: null }));
  for (let i = 0; i < 4; i++) {
    slots[i] = { ...slots[i], doneSessionId: `session-${i}` };
  }
  // slots[4] is the first extra slot in DEFAULT_WEEK
  assert.equal(nextUp(slots), 4);
});

test('nextUp: null when everything is done', () => {
  const slots = DEFAULT_WEEK.map((s) => ({ ...s, doneSessionId: 'done' }));
  assert.equal(nextUp(slots), null);
});

// --- setTier / setPairing -----------------------------------------------------------

test('setTier: returns a new state with the slot tier replaced', () => {
  const state = defaultState();
  const next = setTier(state, 4, 'rec');
  assert.notEqual(next, state);
  assert.equal(next.week.slots[4].tier, 'rec');
  assert.equal(state.week.slots[4].tier, 'extra');
});

test('setTier: does not mutate the input state', () => {
  const state = defaultState();
  const before = JSON.parse(JSON.stringify(state));
  setTier(state, 4, 'rec');
  assert.deepEqual(state, before);
});

test('setPairing: returns a new state with the slot pairingId replaced', () => {
  const state = defaultState();
  const next = setPairing(state, 0, 'chest-triceps');
  assert.notEqual(next, state);
  assert.equal(next.week.slots[0].pairingId, 'chest-triceps');
  assert.equal(state.week.slots[0].pairingId, DEFAULT_WEEK[0].pairingId);
});

test('setPairing: invalid pairingId throws', () => {
  const state = defaultState();
  assert.throws(() => setPairing(state, 0, 'not-a-real-pairing'));
});

test('setPairing: valid pairingId is confirmed via PAIRING_IDS', () => {
  const state = defaultState();
  for (const id of PAIRING_IDS) {
    const next = setPairing(state, 0, id);
    assert.equal(next.week.slots[0].pairingId, id);
  }
});

// --- summary -----------------------------------------------------------

test('summary: counts only rec slots, done and total', () => {
  const slots = DEFAULT_WEEK.map((s) => ({ ...s, doneSessionId: null }));
  slots[0] = { ...slots[0], doneSessionId: 'session-1' };
  const sum = summary(slots);
  assert.deepEqual(sum, { done: 1, total: 4 });
});

test('summary: extra slots marked done do not count', () => {
  const slots = DEFAULT_WEEK.map((s) => ({ ...s, doneSessionId: null }));
  slots[4] = { ...slots[4], doneSessionId: 'session-1' }; // extra slot
  const sum = summary(slots);
  assert.deepEqual(sum, { done: 0, total: 4 });
});

// ---------------------------------------------------------------------------
// Unknown pairingId tolerance (finding 2): imported/corrupt data reaches
// these before migrate's fallback can help (e.g. a slot added by a newer
// build), so they must render something rather than throw.
// ---------------------------------------------------------------------------

test('orderedWeek: an unknown pairingId yields a placeholder pairing instead of undefined', () => {
  const slots = [
    { pairingId: 'legs-and-vibes', tier: 'rec', doneSessionId: null },
    { pairingId: 'chest-triceps', tier: 'rec', doneSessionId: null },
  ];
  const rows = orderedWeek(slots);

  assert.equal(rows[0].pairingId, 'legs-and-vibes');
  assert.deepEqual(rows[0].pairing.groups, ['?', '?']);
  assert.deepEqual(rows[0].pairing.lifts, []);
  assert.equal(rows[1].pairing.groups[0], 'Chest');
});
