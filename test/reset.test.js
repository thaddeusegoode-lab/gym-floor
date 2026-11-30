import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultState } from '../src/schema.js';
import { ensureWeek, weekKey } from '../src/week.js';
import { DEFAULT_WEEK } from '../src/program.js';
import {
  startSession,
  checkRow,
  skipCard,
  activeLive,
  nudgeRow,
} from '../src/session.js';
import { setMax, nudgeMax } from '../src/maxes.js';
import {
  resetWeek,
  resetWeekLayout,
  resetMaxes,
  restartExercise,
  restartWorkout,
  clearHistory,
} from '../src/reset.js';

const NOW = Date.UTC(2026, 10, 27, 12, 0, 0);

function buildState() {
  let state = defaultState();
  state = ensureWeek(state, new Date(NOW));
  return state;
}

// ---------------------------------------------------------------------------
// resetWeek
// ---------------------------------------------------------------------------

test('resetWeek: clears every slot\'s doneSessionId, drops every live session, re-keys the week, and leaves sessions untouched', () => {
  let state = buildState();
  state = {
    ...state,
    week: {
      ...state.week,
      slots: state.week.slots.map((slot, i) => (i < 2 ? { ...slot, doneSessionId: 'x' } : slot)),
    },
    sessions: [{ id: 's1' }],
  };
  state = startSession(state, 3, NOW);

  const later = NOW + 7 * 24 * 60 * 60 * 1000; // a week later
  const next = resetWeek(state, later);

  assert.ok(next.week.slots.every((slot) => slot.doneSessionId === null));
  assert.deepEqual(next.lives, {});
  assert.equal(next.activeSlot, null);
  assert.equal(next.week.key, weekKey(new Date(later)));
  assert.deepEqual(next.sessions, [{ id: 's1' }]);

  // Immutability: the original is untouched.
  assert.equal(state.week.slots[0].doneSessionId, 'x');
  assert.notEqual(state.activeSlot, null);
});

// ---------------------------------------------------------------------------
// resetWeekLayout
// ---------------------------------------------------------------------------

test('resetWeekLayout: slots revert to DEFAULT_WEEK (pairing + tier), doneSessionId clears, live sessions drop', () => {
  let state = buildState();
  state = {
    ...state,
    week: {
      ...state.week,
      slots: state.week.slots.map((slot, i) =>
        i === 0 ? { pairingId: 'chest-back', tier: 'extra', doneSessionId: 'x' } : slot
      ),
    },
  };
  state = startSession(state, 1, NOW);

  const next = resetWeekLayout(state);

  assert.deepEqual(
    next.week.slots.map((s) => ({ pairingId: s.pairingId, tier: s.tier })),
    DEFAULT_WEEK
  );
  assert.ok(next.week.slots.every((slot) => slot.doneSessionId === null));
  assert.deepEqual(next.lives, {});
  assert.equal(next.activeSlot, null);

  // Immutability.
  assert.equal(state.week.slots[0].pairingId, 'chest-back');
});

// ---------------------------------------------------------------------------
// resetMaxes
// ---------------------------------------------------------------------------

test('resetMaxes: maxes revert to the seeded anchors, adjusts/streaks clear, setupDone drops to false', () => {
  let state = buildState();
  state = setMax(state, 'barbell-bench-press', 999);
  state = nudgeMax(state, 'barbell-back-squat', 2);
  state = { ...state, setupDone: true, streaks: { x: 3 }, adjusts: { ...state.adjusts, x: 5 } };

  const next = resetMaxes(state);
  const seeded = defaultState().maxes;

  assert.deepEqual(next.maxes, seeded);
  assert.deepEqual(next.adjusts, {});
  assert.deepEqual(next.streaks, {});
  assert.equal(next.setupDone, false);

  // Immutability.
  assert.equal(state.setupDone, true);
  assert.equal(state.maxes['barbell-bench-press'].max, 999);
});

// ---------------------------------------------------------------------------
// restartExercise
// ---------------------------------------------------------------------------

test('restartExercise: a lift card\'s rows go back to unchecked, un-nudged, at prescribed weight/reps', () => {
  let state = startSession(buildState(), 3, NOW); // chest-triceps
  state = checkRow(state, 0, 0, NOW + 1000);
  state = nudgeRow(state, 0, 1, 'weight', 1);

  const next = restartExercise(state, NOW + 2000);
  const card = activeLive(next).cards[0];

  assert.ok(card.rows.every((row) => row.checked === false));
  assert.ok(card.rows.every((row) => row.checkedAt === null));
  assert.ok(card.rows.every((row) => row.restEndsAt === null));
  assert.ok(card.rows.every((row) => row.weight === row.prescribedWeight));
  assert.ok(card.rows.every((row) => row.reps === row.prescribedReps));
  assert.equal(activeLive(next).lastTouchedAt, NOW + 2000);

  // Only the current card changed -- the rest of the session is untouched.
  assert.deepEqual(activeLive(next).cards.slice(1), activeLive(state).cards.slice(1));

  // Immutability.
  assert.equal(activeLive(state).cards[0].rows[0].checked, true);
});

test('restartExercise: a skipped card un-skips too', () => {
  let state = startSession(buildState(), 3, NOW);
  state = skipCard(state, 0, NOW + 1000);

  const next = restartExercise(state, NOW + 2000);
  const card = activeLive(next).cards[0];
  assert.equal(card.skipped, false);
  assert.equal(card.skippedAt, null);
});

test('restartExercise: on the superset card, both exercises\' rows reset', () => {
  let state = startSession(buildState(), 3, NOW); // chest-triceps -> cards[3] is the superset
  let live = activeLive(state);
  assert.equal(live.cards[3].type, 'superset');
  state = checkRow(state, 3, 0, NOW + 1000); // row 0 = exercise A
  state = checkRow(state, 3, 1, NOW + 1000); // row 1 = exercise B
  state = { ...state, lives: { ...state.lives, [state.activeSlot]: { ...activeLive(state), cardIndex: 3 } } };

  const next = restartExercise(state, NOW + 2000);
  const card = activeLive(next).cards[3];

  assert.ok(card.rows.every((row) => row.checked === false));
  const exerciseIds = new Set(card.rows.map((r) => r.exerciseId));
  assert.equal(exerciseIds.size, 2, 'both exercises are represented');
});

test('restartExercise: the cardio card\'s timer fields clear instead of rows', () => {
  let state = startSession(buildState(), 3, NOW);
  const cardioIndex = activeLive(state).cards.findIndex((c) => c.type === 'cardio');
  state = {
    ...state,
    lives: {
      ...state.lives,
      [state.activeSlot]: {
        ...activeLive(state),
        cardIndex: cardioIndex,
        cards: activeLive(state).cards.map((c, i) =>
          i === cardioIndex ? { ...c, cardioStartedAt: NOW, cardioElapsedMs: 60000, cardioDone: true } : c
        ),
      },
    },
  };

  const next = restartExercise(state, NOW + 2000);
  const card = activeLive(next).cards[cardioIndex];

  assert.equal(card.cardioStartedAt, null);
  assert.equal(card.cardioElapsedMs, 0);
  assert.equal(card.cardioDone, false);
});

test('restartExercise: a no-op without a live session', () => {
  const state = buildState();
  const next = restartExercise(state, NOW);
  assert.equal(next, state);
});

// ---------------------------------------------------------------------------
// restartWorkout
// ---------------------------------------------------------------------------

test('restartWorkout: rebuilds the active live from scratch, keeping activeSlot, cardIndex 0, nothing checked', () => {
  let state = startSession(buildState(), 3, NOW);
  state = checkRow(state, 0, 0, NOW + 1000);
  state = skipCard(state, 1, NOW + 1000);
  state = {
    ...state,
    lives: { ...state.lives, [state.activeSlot]: { ...activeLive(state), cardIndex: 2 } },
  };

  const next = restartWorkout(state, NOW + 5000);
  const live = activeLive(next);

  assert.equal(next.activeSlot, 3);
  assert.equal(live.cardIndex, 0);
  assert.ok(live.cards.every((card) => card.rows.every((row) => row.checked === false)));
  assert.ok(live.cards.every((card) => card.skipped === false));
  assert.equal(live.pairingId, 'chest-triceps');

  // Immutability.
  assert.equal(activeLive(state).cardIndex, 2);
});

test('restartWorkout: a no-op without an active slot', () => {
  const state = buildState();
  const next = restartWorkout(state, NOW);
  assert.equal(next, state);
});

// ---------------------------------------------------------------------------
// clearHistory
// ---------------------------------------------------------------------------

test('clearHistory: drops every session, leaves everything else untouched', () => {
  let state = buildState();
  state = { ...state, sessions: [{ id: 's1' }, { id: 's2' }] };
  state = startSession(state, 3, NOW);

  const next = clearHistory(state);

  assert.deepEqual(next.sessions, []);
  assert.deepEqual(next.maxes, state.maxes);
  assert.deepEqual(next.lives, state.lives);
  assert.equal(next.activeSlot, state.activeSlot);

  // Immutability.
  assert.equal(state.sessions.length, 2);
});
