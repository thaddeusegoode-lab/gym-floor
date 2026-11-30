import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultState } from '../src/schema.js';
import { orderedWeek } from '../src/week.js';
import { LIFTS } from '../src/program.js';
import { workingWeight } from '../src/percent.js';
import {
  TEMPLATES,
  templateMaxes,
  applyStartingWeights,
  skipSetup,
  previewFor,
} from '../src/setup.js';

// ---------------------------------------------------------------------------
// templateMaxes
// ---------------------------------------------------------------------------

test('templateMaxes(215, "intermediate") rounds 0.95x/1.20x body weight to the nearest 5 lb', () => {
  const { bench, squat } = templateMaxes(215, 'intermediate');
  // 0.95 * 215 = 204.25 -> rounds to 205; 1.20 * 215 = 258 -> rounds to 260.
  assert.equal(bench, 205);
  assert.equal(squat, 260);
});

test('templateMaxes: every level in TEMPLATES produces a bench/squat pair', () => {
  for (const level of Object.keys(TEMPLATES)) {
    const { bench, squat } = templateMaxes(200, level);
    assert.equal(typeof bench, 'number');
    assert.equal(typeof squat, 'number');
  }
});

// ---------------------------------------------------------------------------
// applyStartingWeights
// ---------------------------------------------------------------------------

test('applyStartingWeights: sets both anchor maxes to "you", stores body weight, marks setup done', () => {
  const state = defaultState();
  const next = applyStartingWeights(state, { bodyWeight: 200, bench: 215, squat: 275 });

  assert.equal(next.maxes['barbell-bench-press'].max, 215);
  assert.equal(next.maxes['barbell-bench-press'].source, 'you');
  assert.equal(next.maxes['barbell-back-squat'].max, 275);
  assert.equal(next.maxes['barbell-back-squat'].source, 'you');
  assert.equal(next.bodyWeight, 200);
  assert.equal(next.setupDone, true);
});

test('applyStartingWeights: clears any adjust on the two anchors', () => {
  let state = defaultState();
  state = {
    ...state,
    adjusts: { ...state.adjusts, 'barbell-bench-press': 10, 'barbell-back-squat': 15 },
  };
  const next = applyStartingWeights(state, { bodyWeight: 200, bench: 215, squat: 275 });

  assert.equal(next.adjusts['barbell-bench-press'], undefined);
  assert.equal(next.adjusts['barbell-back-squat'], undefined);
});

test('applyStartingWeights: never mutates the input state', () => {
  const state = defaultState();
  const snapshotMaxes = JSON.stringify(state.maxes);
  const snapshotSetupDone = state.setupDone;
  const snapshotBodyWeight = state.bodyWeight;

  applyStartingWeights(state, { bodyWeight: 200, bench: 215, squat: 275 });

  assert.equal(JSON.stringify(state.maxes), snapshotMaxes);
  assert.equal(state.setupDone, snapshotSetupDone);
  assert.equal(state.bodyWeight, snapshotBodyWeight);
});

// ---------------------------------------------------------------------------
// skipSetup
// ---------------------------------------------------------------------------

test('skipSetup: marks setup done without touching maxes or body weight', () => {
  const state = defaultState();
  const next = skipSetup(state);

  assert.equal(next.setupDone, true);
  assert.deepEqual(next.maxes, state.maxes);
  assert.equal(next.bodyWeight, state.bodyWeight);
  assert.equal(state.setupDone, false, 'input is untouched');
});

// ---------------------------------------------------------------------------
// previewFor
// ---------------------------------------------------------------------------

function benchPrescription(state) {
  const rows = orderedWeek(state.week.slots);
  for (const row of rows) {
    const lift = row.pairing.lifts.find((l) => l.exerciseId === 'barbell-bench-press');
    if (lift) return lift;
  }
  return null;
}

function squatPrescription(state) {
  const rows = orderedWeek(state.week.slots);
  for (const row of rows) {
    const lift = row.pairing.lifts.find((l) => l.exerciseId === 'barbell-back-squat');
    if (lift) return lift;
  }
  return null;
}

test('previewFor: returns the real program numbers for bench and squat', () => {
  const state = defaultState();
  const { benchSet, squatSet } = previewFor(state, { bench: 205, squat: 225 });

  const benchP = benchPrescription(state);
  const squatP = squatPrescription(state);
  const benchLift = LIFTS['barbell-bench-press'];
  const squatLift = LIFTS['barbell-back-squat'];

  assert.equal(benchSet.sets, benchP.sets);
  assert.equal(benchSet.reps, benchP.reps);
  assert.equal(
    benchSet.weight,
    workingWeight({ max: 205, reps: benchP.reps, step: benchLift.step, adjust: 0, min: benchLift.min })
  );

  assert.equal(squatSet.sets, squatP.sets);
  assert.equal(squatSet.reps, squatP.reps);
  assert.equal(
    squatSet.weight,
    workingWeight({ max: 225, reps: squatP.reps, step: squatLift.step, adjust: 0, min: squatLift.min })
  );
});

test('previewFor: derivedCount is every LIFTS entry except the two anchors, on a fresh state', () => {
  const state = defaultState();
  const { derivedCount } = previewFor(state, { bench: 205, squat: 225 });

  assert.equal(derivedCount, Object.keys(LIFTS).length - 2);
});

test('previewFor: a lift already set by Henry no longer counts toward derivedCount', () => {
  let state = defaultState();
  state = {
    ...state,
    maxes: { ...state.maxes, 'dumbbell-row': { max: 70, source: 'you', setAt: new Date().toISOString() } },
  };
  const { derivedCount } = previewFor(state, { bench: 205, squat: 225 });

  assert.equal(derivedCount, Object.keys(LIFTS).length - 3);
});
