import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateLift, applyProgression } from '../src/progression.js';

test('evaluateLift: all rows hit returns deltaSteps +1 and streak 0', () => {
  const rows = [
    { weight: 185, reps: 5, prescribedWeight: 185, prescribedReps: 5, checked: true },
    { weight: 185, reps: 5, prescribedWeight: 185, prescribedReps: 5, checked: true },
    { weight: 185, reps: 5, prescribedWeight: 185, prescribedReps: 5, checked: true },
  ];
  const result = evaluateLift(rows, 0);
  assert.deepEqual(result, { deltaSteps: 1, streak: 0 });
});

// Spec: "If two consecutive sessions miss reps on two or more sets, adjust
// drops." A session missing one set is not such a session, so it neither
// drops nor starts (nor continues) a streak.
test('evaluateLift: one row short returns deltaSteps 0 and streak 0', () => {
  const rows = [
    { weight: 185, reps: 5, prescribedWeight: 185, prescribedReps: 5, checked: true },
    { weight: 185, reps: 4, prescribedWeight: 185, prescribedReps: 5, checked: true },
    { weight: 185, reps: 5, prescribedWeight: 185, prescribedReps: 5, checked: true },
  ];
  assert.deepEqual(evaluateLift(rows, 0), { deltaSteps: 0, streak: 0 });
});

test('evaluateLift: one row short resets a streak already running', () => {
  const rows = [
    { weight: 185, reps: 5, prescribedWeight: 185, prescribedReps: 5, checked: true },
    { weight: 185, reps: 4, prescribedWeight: 185, prescribedReps: 5, checked: true },
    { weight: 185, reps: 5, prescribedWeight: 185, prescribedReps: 5, checked: true },
  ];
  assert.deepEqual(evaluateLift(rows, 1), { deltaSteps: 0, streak: 0 });
});

test('evaluateLift: a one-short session between two 2+-short sessions prevents the drop', () => {
  const twoShort = [
    { weight: 185, reps: 4, prescribedWeight: 185, prescribedReps: 5, checked: true },
    { weight: 185, reps: 4, prescribedWeight: 185, prescribedReps: 5, checked: true },
    { weight: 185, reps: 5, prescribedWeight: 185, prescribedReps: 5, checked: true },
  ];
  const oneShort = [
    { weight: 185, reps: 5, prescribedWeight: 185, prescribedReps: 5, checked: true },
    { weight: 185, reps: 4, prescribedWeight: 185, prescribedReps: 5, checked: true },
    { weight: 185, reps: 5, prescribedWeight: 185, prescribedReps: 5, checked: true },
  ];

  let streak = 0;
  ({ streak } = evaluateLift(twoShort, streak));
  assert.equal(streak, 1);
  ({ streak } = evaluateLift(oneShort, streak));
  assert.equal(streak, 0, 'the streak breaks');

  const third = evaluateLift(twoShort, streak);
  assert.deepEqual(third, { deltaSteps: 0, streak: 1 }, 'so the next 2+-short session only starts a new streak');
});

test('evaluateLift: a full success resets the streak and steps up', () => {
  const allHit = [
    { weight: 185, reps: 5, prescribedWeight: 185, prescribedReps: 5, checked: true },
    { weight: 185, reps: 5, prescribedWeight: 185, prescribedReps: 5, checked: true },
  ];
  assert.deepEqual(evaluateLift(allHit, 1), { deltaSteps: 1, streak: 0 });
});

test('evaluateLift: two rows short with streak 0 returns deltaSteps 0 and streak 1', () => {
  const rows = [
    { weight: 185, reps: 4, prescribedWeight: 185, prescribedReps: 5, checked: true },
    { weight: 185, reps: 4, prescribedWeight: 185, prescribedReps: 5, checked: true },
    { weight: 185, reps: 5, prescribedWeight: 185, prescribedReps: 5, checked: true },
  ];
  const result = evaluateLift(rows, 0);
  assert.deepEqual(result, { deltaSteps: 0, streak: 1 });
});

test('evaluateLift: two rows short with streak 1 returns deltaSteps -1 and streak 0', () => {
  const rows = [
    { weight: 185, reps: 4, prescribedWeight: 185, prescribedReps: 5, checked: true },
    { weight: 185, reps: 4, prescribedWeight: 185, prescribedReps: 5, checked: true },
    { weight: 185, reps: 5, prescribedWeight: 185, prescribedReps: 5, checked: true },
  ];
  const result = evaluateLift(rows, 1);
  assert.deepEqual(result, { deltaSteps: -1, streak: 0 });
});

// ---------------------------------------------------------------------------
// applyProgression reads a stored session's `sets` (finding 7: cards no
// longer carry rows). `expectedSets` comes from the program, so a set that
// was never checked is absent from `sets` and still counts as short.
// ---------------------------------------------------------------------------

function liftSet(exerciseId, setIndex, overrides = {}) {
  const base = {
    'barbell-bench-press': { weight: 175, reps: 5 },
    'cable-chest-fly': { weight: 70, reps: 12 },
    'cable-triceps-pushdown': { weight: 100, reps: 10 },
    'barbell-skull-crusher': { weight: 50, reps: 12 },
  }[exerciseId];
  return {
    sessionId: 's1',
    exerciseId,
    setIndex,
    prescribedWeight: base.weight,
    prescribedReps: base.reps,
    weight: base.weight,
    reps: base.reps,
    at: 1000 + setIndex,
    ...overrides,
  };
}

function storedSession({ cards, sets, pairingId = 'chest-triceps' }) {
  return { id: 's1', pairingId, programVersion: 1, status: 'done', cards, sets };
}

function slim(type, exerciseIds, skipped = false) {
  return { type, exerciseIds, skipped, skippedAt: skipped ? 2000 : null };
}

test('applyProgression: adds 5 to bench adjusts when every prescribed set hit', () => {
  // chest-triceps prescribes 4 sets of bench.
  const session = storedSession({
    cards: [slim('lift', ['barbell-bench-press'])],
    sets: [0, 1, 2, 3].map((i) => liftSet('barbell-bench-press', i)),
  });
  const result = applyProgression({ adjusts: {}, streaks: {} }, session);
  assert.equal(result.adjusts['barbell-bench-press'], 5);
});

test('applyProgression: adds 10 to a cable lift when every prescribed set hit', () => {
  // chest-triceps prescribes 3 sets of cable chest fly.
  const session = storedSession({
    cards: [slim('lift', ['cable-chest-fly'])],
    sets: [0, 1, 2].map((i) => liftSet('cable-chest-fly', i)),
  });
  const result = applyProgression({ adjusts: {}, streaks: {} }, session);
  assert.equal(result.adjusts['cable-chest-fly'], 10);
});

test('applyProgression: an unchecked set is absent from `sets` and still counts as short', () => {
  // Three of four prescribed bench sets logged, all hit: one short, so no
  // step up.
  const session = storedSession({
    cards: [slim('lift', ['barbell-bench-press'])],
    sets: [0, 1, 2].map((i) => liftSet('barbell-bench-press', i)),
  });
  const result = applyProgression({ adjusts: {}, streaks: {} }, session);

  assert.equal(result.adjusts['barbell-bench-press'], undefined);
  assert.equal(result.streaks['barbell-bench-press'], 0, 'one short does not start a streak');
});

test('applyProgression: two unchecked sets with a streak already running drops the adjust', () => {
  const session = storedSession({
    cards: [slim('lift', ['barbell-bench-press'])],
    sets: [0, 1].map((i) => liftSet('barbell-bench-press', i)),
  });
  const result = applyProgression(
    { adjusts: { 'barbell-bench-press': 10 }, streaks: { 'barbell-bench-press': 1 } },
    session
  );

  assert.equal(result.adjusts['barbell-bench-press'], 5);
  assert.equal(result.streaks['barbell-bench-press'], 0);
});

test('applyProgression: skipped card leaves adjusts untouched even though its sets were logged', () => {
  const session = storedSession({
    cards: [slim('lift', ['barbell-bench-press'], true)],
    sets: [
      ...[0, 1, 2, 3].map((i) => liftSet('barbell-bench-press', i)),
      { sessionId: 's1', exerciseId: 'barbell-bench-press', skipped: true, at: 2000 },
    ],
  });
  const result = applyProgression({ adjusts: { 'barbell-bench-press': 0 }, streaks: {} }, session);
  assert.equal(result.adjusts['barbell-bench-press'], 0);
});

test('applyProgression: applies progression to both exercises in a superset', () => {
  // chest-triceps' superset is pushdown (3 sets) + skull crusher (3 sets).
  const session = storedSession({
    cards: [slim('superset', ['cable-triceps-pushdown', 'barbell-skull-crusher'])],
    sets: [
      ...[0, 1, 2].map((i) => liftSet('cable-triceps-pushdown', i)),
      ...[0, 1, 2].map((i) => liftSet('barbell-skull-crusher', i)),
    ],
  });
  const result = applyProgression({ adjusts: {}, streaks: {} }, session);

  assert.equal(result.adjusts['cable-triceps-pushdown'], 10);
  assert.equal(result.adjusts['barbell-skull-crusher'], 5);
});

test('applyProgression: core and cardio cards are ignored', () => {
  const session = storedSession({
    cards: [slim('core', ['plank']), slim('cardio', [])],
    sets: [{ sessionId: 's1', exerciseId: 'plank', setIndex: 0, prescribedWeight: null, prescribedReps: 45, weight: null, reps: 45, at: 1000 }],
  });
  const result = applyProgression({ adjusts: {}, streaks: {} }, session);
  assert.deepEqual(result.adjusts, {});
  assert.deepEqual(result.streaks, {});
});

test('applyProgression: an unknown pairingId invents no shortfall (expectedSets falls back to what was logged)', () => {
  const session = storedSession({
    pairingId: 'legs-and-vibes',
    cards: [slim('lift', ['barbell-bench-press'])],
    sets: [0, 1].map((i) => liftSet('barbell-bench-press', i)),
  });
  const result = applyProgression({ adjusts: {}, streaks: {} }, session);
  assert.equal(result.adjusts['barbell-bench-press'], 5);
});

// ---------------------------------------------------------------------------
// evaluateLift's expectedSets argument
// ---------------------------------------------------------------------------

test('evaluateLift: expectedSets beyond the rows given counts the missing sets as short', () => {
  const rows = [
    { weight: 185, reps: 5, prescribedWeight: 185, prescribedReps: 5 },
    { weight: 185, reps: 5, prescribedWeight: 185, prescribedReps: 5 },
  ];
  assert.deepEqual(evaluateLift(rows, 0, 4), { deltaSteps: 0, streak: 1 });
  assert.deepEqual(evaluateLift(rows, 1, 4), { deltaSteps: -1, streak: 0 });
  assert.deepEqual(evaluateLift(rows, 0, 3), { deltaSteps: 0, streak: 0 });
  assert.deepEqual(evaluateLift(rows, 0, 2), { deltaSteps: 1, streak: 0 });
});

test('evaluateLift: no rows and no expected sets leaves the streak alone', () => {
  assert.deepEqual(evaluateLift([], 1, 0), { deltaSteps: 0, streak: 1 });
});
