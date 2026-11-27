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

test('evaluateLift: one row short returns deltaSteps 0 and streak 1', () => {
  const rows = [
    { weight: 185, reps: 5, prescribedWeight: 185, prescribedReps: 5, checked: true },
    { weight: 185, reps: 4, prescribedWeight: 185, prescribedReps: 5, checked: true },
    { weight: 185, reps: 5, prescribedWeight: 185, prescribedReps: 5, checked: true },
  ];
  const result = evaluateLift(rows, 0);
  assert.deepEqual(result, { deltaSteps: 0, streak: 1 });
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

test('applyProgression: adds 5 to bench adjusts for successful lift', () => {
  const state = {
    adjusts: {},
    streaks: {},
  };
  const session = {
    cards: [
      {
        type: 'lift',
        exerciseIds: ['barbell-bench-press'],
        skipped: false,
        rows: [
          { exerciseId: 'barbell-bench-press', weight: 185, reps: 5, prescribedWeight: 185, prescribedReps: 5, checked: true },
          { exerciseId: 'barbell-bench-press', weight: 185, reps: 5, prescribedWeight: 185, prescribedReps: 5, checked: true },
          { exerciseId: 'barbell-bench-press', weight: 185, reps: 5, prescribedWeight: 185, prescribedReps: 5, checked: true },
        ],
      },
    ],
  };
  const result = applyProgression(state, session);
  assert.equal(result.adjusts['barbell-bench-press'], 5);
});

test('applyProgression: adds 10 to cable lift adjusts for successful lift', () => {
  const state = {
    adjusts: {},
    streaks: {},
  };
  const session = {
    cards: [
      {
        type: 'lift',
        exerciseIds: ['cable-chest-fly'],
        skipped: false,
        rows: [
          { exerciseId: 'cable-chest-fly', weight: 70, reps: 12, prescribedWeight: 70, prescribedReps: 12, checked: true },
          { exerciseId: 'cable-chest-fly', weight: 70, reps: 12, prescribedWeight: 70, prescribedReps: 12, checked: true },
          { exerciseId: 'cable-chest-fly', weight: 70, reps: 12, prescribedWeight: 70, prescribedReps: 12, checked: true },
        ],
      },
    ],
  };
  const result = applyProgression(state, session);
  assert.equal(result.adjusts['cable-chest-fly'], 10);
});

test('applyProgression: skipped card leaves adjusts untouched', () => {
  const state = {
    adjusts: { 'barbell-bench-press': 0 },
    streaks: {},
  };
  const session = {
    cards: [
      {
        type: 'lift',
        exerciseIds: ['barbell-bench-press'],
        skipped: true,
        rows: [
          { exerciseId: 'barbell-bench-press', weight: 185, reps: 5, prescribedWeight: 185, prescribedReps: 5, checked: true },
          { exerciseId: 'barbell-bench-press', weight: 185, reps: 5, prescribedWeight: 185, prescribedReps: 5, checked: true },
        ],
      },
    ],
  };
  const result = applyProgression(state, session);
  assert.equal(result.adjusts['barbell-bench-press'], 0);
});

test('applyProgression: applies progression to both exercises in a superset', () => {
  const state = {
    adjusts: {},
    streaks: {},
  };
  const session = {
    cards: [
      {
        type: 'superset',
        exerciseIds: ['barbell-bench-press', 'cable-triceps-pushdown'],
        skipped: false,
        rows: [
          { exerciseId: 'barbell-bench-press', weight: 185, reps: 5, prescribedWeight: 185, prescribedReps: 5, checked: true },
          { exerciseId: 'cable-triceps-pushdown', weight: 100, reps: 10, prescribedWeight: 100, prescribedReps: 10, checked: true },
        ],
      },
    ],
  };
  const result = applyProgression(state, session);
  assert.equal(result.adjusts['barbell-bench-press'], 5);
  assert.equal(result.adjusts['cable-triceps-pushdown'], 10);
});
