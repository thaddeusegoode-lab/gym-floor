// A target lighter than the equipment's lightest load (1.4.2). The working
// weight used to be clamped UP to the lift's `min`, so a 150 lb beginner
// with an estimated 25 lb skull crusher max was told to do 12 reps with the
// 45 lb bar. Below the minimum there is now no prescribed weight: the card
// carries guidance, the lifter picks a weight, and the sets still log.
import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultState, migrate } from '../src/schema.js';
import { LIFTS, PAIRINGS } from '../src/program.js';
import * as percent from '../src/percent.js';
import { resolveMax, setMax, nudgeMax } from '../src/maxes.js';
import { TEMPLATES, templateMaxes, applyStartingWeights, previewFor } from '../src/setup.js';
import {
  activeLive,
  buildCards,
  checkRow,
  completeSession,
  finishSession,
  lastSets,
  nudgeRow,
  recomputeRows,
  startSession,
  summaryFromLive,
} from '../src/session.js';
import { restartExercise } from '../src/reset.js';
import { renderLiftCard, primaryAction } from '../src/ui/lift.js';
import { renderSetup } from '../src/ui/setup.js';
import { renderMaxes, bindMaxes } from '../src/ui/maxes.js';
import { renderHistory } from '../src/ui/history.js';
import { createStore } from '../src/store.js';

const { PCT, workingWeight } = percent;

const NOW = new Date(2026, 11, 30, 10, 0, 0).getTime();
const SKULL = 'barbell-skull-crusher';
const BENCH = 'barbell-bench-press';
const CHEST_TRICEPS_SLOT = 3;
const SUPERSET = 3; // card index; rows alternate pushdown (A), skull crusher (B)

function presetState(bodyWeight, level) {
  const { bench, squat } = templateMaxes(bodyWeight, level);
  return applyStartingWeights(defaultState(new Date(NOW)), { bodyWeight, bench, squat });
}

function skullRows(cards) {
  return cards.flatMap((c) => c.rows).filter((r) => r.exerciseId === SKULL);
}

function beginnerSession() {
  return startSession(presetState(150, 'beginner'), CHEST_TRICEPS_SLOT, NOW);
}

function supersetRow(state, i) {
  return activeLive(state).cards[SUPERSET].rows[i];
}

// ---------------------------------------------------------------------------
// The reported example
// ---------------------------------------------------------------------------

test('150 lb beginner: the 45 lb bar is not prescribed off a 25 lb skull crusher max', () => {
  const state = presetState(150, 'beginner');
  assert.equal(resolveMax(state, SKULL).max, 25);

  for (const pairingId of ['chest-triceps', 'shoulders-triceps']) {
    const rows = skullRows(buildCards(state, pairingId));
    assert.equal(rows.length, 3);
    for (const row of rows) {
      assert.equal(row.prescribedWeight, null, pairingId);
      assert.equal(row.weight, null, pairingId);
      assert.equal(row.aim, 15, pairingId);
    }
  }
});

test('180 lb intermediate: his whole estimated 45 lb max is not prescribed for reps', () => {
  const state = presetState(180, 'intermediate');
  assert.equal(resolveMax(state, SKULL).max, 45);

  for (const pairingId of ['chest-triceps', 'shoulders-triceps']) {
    for (const row of skullRows(buildCards(state, pairingId))) {
      assert.equal(row.prescribedWeight, null, pairingId);
    }
  }
});

test('every preset, body weight and lift: prescribed only when the target reaches the minimum', () => {
  for (const level of Object.keys(TEMPLATES)) {
    for (let bodyWeight = 80; bodyWeight <= 320; bodyWeight += 5) {
      const state = presetState(bodyWeight, level);
      for (const pairing of PAIRINGS) {
        for (const row of buildCards(state, pairing.id).flatMap((c) => c.rows)) {
          const lift = LIFTS[row.exerciseId];
          if (!lift) continue;
          const target = resolveMax(state, row.exerciseId).max * PCT[row.prescribedReps];
          const where = `${bodyWeight} ${level} ${pairing.id}/${row.exerciseId} target ${target}`;
          if (target < lift.min) {
            assert.equal(row.prescribedWeight, null, where);
            assert.ok(row.aim <= target, where);
          } else {
            assert.ok(row.prescribedWeight >= lift.min, where);
            // Only ordinary nearest-step rounding is left.
            assert.ok(row.prescribedWeight <= target + lift.step / 2, where);
            assert.ok(!('aim' in row), where);
          }
        }
      }
    }
  }
});

// ---------------------------------------------------------------------------
// percent.js
// ---------------------------------------------------------------------------

test('workingWeight: null just under the minimum, the minimum exactly at it', () => {
  // 0.85 * 50 = 42.5: rounding to the nearest 5 alone would reach the bar.
  assert.equal(workingWeight({ max: 50, reps: 5, step: 5, min: 45 }), null);
  assert.equal(workingWeight({ max: 60, reps: 8, step: 5, min: 45 }), 45);
});

test('workingWeight: an earned adjust counts toward the target', () => {
  assert.equal(workingWeight({ max: 50, reps: 5, step: 5, min: 45, adjust: 5 }), 50);
});

test('prescribe: suggests the target rounded down to 5 lb, never below zero', () => {
  assert.deepEqual(percent.prescribe({ max: 25, reps: 12, step: 5, min: 45 }), { weight: null, suggested: 15 });
  assert.deepEqual(percent.prescribe({ max: 5, reps: 12, step: 5, min: 5 }), { weight: null, suggested: 0 });
  assert.deepEqual(percent.prescribe({ max: 5, reps: 12, step: 5, min: 5, adjust: -10 }), { weight: null, suggested: 0 });
  assert.deepEqual(percent.prescribe({ max: 205, reps: 8, step: 5, min: 45 }), { weight: 155, suggested: null });
});

// ---------------------------------------------------------------------------
// Picking a weight and logging it
// ---------------------------------------------------------------------------

test('nudgeRow: the first tap fills in the suggestion, then it moves by 5 below the bar', () => {
  let state = beginnerSession();
  state = nudgeRow(state, SUPERSET, 1, 'weight', 1);
  assert.equal(supersetRow(state, 1).weight, 15);
  state = nudgeRow(state, SUPERSET, 1, 'weight', 1);
  assert.equal(supersetRow(state, 1).weight, 20);
  for (let i = 0; i < 10; i++) state = nudgeRow(state, SUPERSET, 1, 'weight', -1);
  assert.equal(supersetRow(state, 1).weight, 5);
  assert.equal(supersetRow(state, 1).prescribedWeight, null, 'picking is not prescribing');
});

test('nudgeRow: a suggestion under 5 lb starts at 5', () => {
  let state = setMax(beginnerSession(), SKULL, 5);
  state = recomputeRows(state, SKULL);
  assert.equal(supersetRow(state, 1).aim, 0);
  state = nudgeRow(state, SUPERSET, 1, 'weight', 1);
  assert.equal(supersetRow(state, 1).weight, 5);
});

test('nudgeRow: a picked weight carries to later unchecked sets that still match, and only those', () => {
  let state = beginnerSession();
  state = nudgeRow(state, SUPERSET, 1, 'weight', 1); // all 15
  assert.equal(supersetRow(state, 3).weight, 15);
  assert.equal(supersetRow(state, 5).weight, 15);
  assert.equal(supersetRow(state, 0).weight, supersetRow(state, 0).prescribedWeight, 'other half untouched');

  state = nudgeRow(state, SUPERSET, 5, 'weight', 1); // set 3 now differs
  state = nudgeRow(state, SUPERSET, 3, 'weight', -1); // set 2 differs too
  assert.deepEqual([1, 3, 5].map((i) => supersetRow(state, i).weight), [15, 10, 20]);

  state = checkRow(state, SUPERSET, 3, NOW);
  state = nudgeRow(state, SUPERSET, 1, 'weight', -1);
  assert.deepEqual([1, 3, 5].map((i) => supersetRow(state, i).weight), [10, 10, 20]);
});

test('nudgeRow: an ordinary prescribed row does not carry its nudge to later sets', () => {
  const state = nudgeRow(beginnerSession(), 0, 0, 'weight', 1);
  const [first, second] = activeLive(state).cards[0].rows;
  assert.equal(first.weight, first.prescribedWeight + 5);
  assert.equal(second.weight, second.prescribedWeight);
});

test('logging: a picked weight lands in the session, last time, and pounds moved', () => {
  let state = nudgeRow(beginnerSession(), SUPERSET, 1, 'weight', 1);
  for (const i of [1, 3, 5]) state = checkRow(state, SUPERSET, i, NOW + i);
  assert.equal(summaryFromLive(activeLive(state), NOW).lbMoved, 3 * 15 * 12);

  const done = finishSession(state, NOW + 1000);
  const sets = done.sessions[0].sets;
  assert.deepEqual(sets.map((s) => [s.weight, s.reps, s.prescribedWeight, s.aim]),
    [[15, 12, null, 15], [15, 12, null, 15], [15, 12, null, 15]]);
  assert.deepEqual(lastSets(done, SKULL)[0], { weight: 15, reps: 12 });
  // Survives a save/load round trip.
  assert.deepEqual(migrate(JSON.parse(JSON.stringify(done))).sessions[0].sets, sets);
});

test('logging: a set can be checked with no weight picked, and every screen can show it', () => {
  let state = beginnerSession();
  state = { ...state, lives: { [CHEST_TRICEPS_SLOT]: { ...activeLive(state), cardIndex: SUPERSET } } };
  for (let i = 0; i < 6; i++) state = primaryAction(state, NOW + i);
  assert.ok(activeLive(state).cards[SUPERSET].rows.every((r) => r.checked));
  const cardHtml = renderLiftCard(state, activeLive(state).cards[SUPERSET], { now: NOW + 5000 });
  assert.doesNotMatch(cardHtml, /null|NaN|undefined/);

  const done = finishSession(state, NOW + 1000);
  assert.deepEqual(lastSets(done, SKULL)[0], { weight: null, reps: 12 });

  const history = renderHistory({ ...done, ui: { history: { session: done.sessions[0].id } } });
  assert.doesNotMatch(history, /null|NaN|undefined/);

  let next = startSession(done, CHEST_TRICEPS_SLOT, NOW + 2000);
  next = checkRow(next, SUPERSET, 0, NOW + 3000);
  const html = renderLiftCard(next, activeLive(next).cards[SUPERSET], { now: NOW + 9000 });
  assert.match(html, /Last time 12 · 12 · 12 reps/);
});

test('restartExercise: clears a picked weight back to unpicked', () => {
  let state = beginnerSession();
  state = { ...state, lives: { [CHEST_TRICEPS_SLOT]: { ...activeLive(state), cardIndex: SUPERSET } } };
  state = nudgeRow(state, SUPERSET, 1, 'weight', 1);
  state = restartExercise(state, NOW);
  assert.equal(supersetRow(state, 1).weight, null);
  assert.equal(supersetRow(state, 1).aim, 15);
});

test('recomputeRows: moves between guidance and a prescribed weight as the max changes', () => {
  let state = recomputeRows(setMax(beginnerSession(), SKULL, 100), SKULL);
  assert.equal(supersetRow(state, 1).prescribedWeight, 65);
  assert.ok(!('aim' in supersetRow(state, 1)));

  state = recomputeRows(setMax(state, SKULL, 30), SKULL);
  assert.equal(supersetRow(state, 1).prescribedWeight, null);
  assert.equal(supersetRow(state, 1).weight, null);
  assert.equal(supersetRow(state, 1).aim, 15);
});

// ---------------------------------------------------------------------------
// Progression with nothing prescribed: earn a step by doing every set at the
// suggested weight or more, otherwise leave the target alone.
// ---------------------------------------------------------------------------

function finishSkull({ weight, reps = 12, sets = 3 }) {
  let state = beginnerSession();
  const live = activeLive(state);
  const cards = live.cards.map((c, i) => (i !== SUPERSET ? c : {
    ...c,
    rows: c.rows.map((r) => (r.exerciseId === SKULL && r.setIndex < sets
      ? { ...r, weight, reps, checked: true, checkedAt: NOW } : r)),
  }));
  state = { ...state, streaks: { ...state.streaks, [SKULL]: 1 }, lives: { [CHEST_TRICEPS_SLOT]: { ...live, cards } } };
  return completeSession(state, NOW + 1000).adjusts[SKULL] || 0;
}

test('progression: every set at the suggested weight earns a step', () => {
  assert.equal(finishSkull({ weight: 15 }), 5);
});

test('progression: blank, lighter, short or missing sets neither earn nor drop', () => {
  assert.equal(finishSkull({ weight: null }), 0);
  assert.equal(finishSkull({ weight: 10 }), 0);
  assert.equal(finishSkull({ weight: 15, reps: 8 }), 0);
  assert.equal(finishSkull({ weight: 15, sets: 1 }), 0);
});

test('progression: a cable lift worked under its lightest plate steps up to that plate, not past it', () => {
  const CABLE = 'cable-lateral-raise'; // 10 lb steps, target 6.5
  let state = startSession(presetState(150, 'beginner'), 6, NOW);
  const rows = () => activeLive(state).cards[SUPERSET].rows;
  assert.equal(rows()[1].exerciseId, CABLE);
  assert.equal(rows()[1].aim, 5);
  state = nudgeRow(state, SUPERSET, 1, 'weight', 1);
  for (const i of [1, 3, 5]) state = checkRow(state, SUPERSET, i, NOW + i);
  state = completeSession(state, NOW + 1000);

  state = startSession(state, 6, NOW + 2000);
  assert.equal(rows()[1].prescribedWeight, 10);
});

// ---------------------------------------------------------------------------
// What the screens say
// ---------------------------------------------------------------------------

test('lift card: guidance replaces the percent line, and no 45 lb set is shown', () => {
  let state = beginnerSession();
  const guidance =
    /target is about 15 lb total, lighter than the empty 45 lb bar\. Use a lighter dumbbell or cable version, or find a comfortable weight\./;

  // On screen from the start, while the A half is still the active one.
  const before = renderLiftCard(state, activeLive(state).cards[SUPERSET], { now: NOW });
  assert.match(before, guidance);
  assert.match(before, /Barbell Skull Crusher: your target/);

  state = checkRow(state, SUPERSET, 0, NOW);
  const html = renderLiftCard(state, activeLive(state).cards[SUPERSET], { now: NOW + 5000 });
  assert.match(html, guidance);
  assert.equal(html.match(guidance).length, 1);
  assert.match(html, new RegExp(`data-adjust="${SKULL}"`));
  assert.match(html, /data-nudge="1">Pick weight × 12</);
  assert.doesNotMatch(html, /45 lb ×|45 lb is|null/);
});

test('lift card: the stepper on an unpicked row offers weight buttons in 5 lb steps', () => {
  // Cable lateral raise: a 10 lb stack step, but a lighter dumbbell moves in 5s.
  const slot = 6; // quads-shoulders
  let state = startSession(presetState(150, 'beginner'), slot, NOW);
  const rowIndex = activeLive(state).cards[SUPERSET].rows.findIndex((r) => r.exerciseId === 'cable-lateral-raise');
  assert.equal(supersetRow(state, rowIndex).prescribedWeight, null);
  state = { ...state, ui: { stepper: { cardIndex: SUPERSET, rowIndex } } };
  const html = renderLiftCard(state, activeLive(state).cards[SUPERSET], { now: NOW });
  assert.match(html, /aria-label="Weight \+5 lb"/);
});

test('lift card: a target under 5 lb names no number and gives a dumbbell-specific way down', () => {
  const pairing = PAIRINGS.findIndex((p) => p.id === 'back-rear-delts');
  let state = presetState(150, 'beginner');
  state = {
    ...state,
    week: { ...state.week, slots: state.week.slots.map((s, i) => (i === 0 ? { ...s, pairingId: PAIRINGS[pairing].id } : s)) },
  };
  state = startSession(state, 0, NOW);
  const html = renderLiftCard(state, activeLive(state).cards[SUPERSET], { now: NOW });
  assert.match(html, /target is lighter than the lightest 5 lb dumbbells\. Use a resistance band or no weight/);
});

test('setup preview: never quotes the bar for a target under it', () => {
  const state = defaultState();
  const { benchSet } = previewFor(state, { bench: 50, squat: 225 });
  assert.equal(benchSet.weight, null);
  assert.equal(benchSet.suggested, 40);
  const html = renderSetup({ ...state, ui: { setup: { bodyWeight: 80, bench: 50, squat: 225, level: null } } });
  assert.match(html, /Bench day &middot; 4 sets of 5 at about 40 lb, lighter than the empty 45 lb bar/);
});

test('max sheet preview: never quotes the bar for a target under it', () => {
  const state = {
    ...defaultState(),
    ui: { maxes: { sheet: SKULL, setup: null, returnTo: null, mode: 'one', value: 25, reps: 5, weight: 20 } },
  };
  assert.match(renderMaxes(state), /Today: 3 sets of 12 at about 15 lb, lighter than the empty 45 lb bar/);
});

// ---------------------------------------------------------------------------
// Maxes below the bar can be entered: the − button used to raise a 25 lb max
// to 45, and with it every weight derived from it.
// ---------------------------------------------------------------------------

test('nudgeMax: − lowers an estimated max that is already under the equipment minimum', () => {
  const state = presetState(150, 'beginner');
  assert.equal(resolveMax(nudgeMax(state, SKULL, -1), SKULL).max, 20);
  assert.equal(resolveMax(nudgeMax(state, SKULL, 1), SKULL).max, 30);
});

test('max sheet: − lowers the one-rep and rep-max weights under the equipment minimum', () => {
  const store = createStore(defaultState(), { storage: { getItem: () => null, setItem: () => {} } });
  const ui = { sheet: SKULL, setup: null, returnTo: null, mode: 'one', value: 25, reps: 5, weight: 20 };
  store.set((s) => ({ ...s, ui: { maxes: ui } }));

  const handlers = {};
  const root = {
    addEventListener: (type, fn) => { (handlers[type] ||= []).push(fn); },
    removeEventListener: () => {},
    contains: () => true,
    querySelector: () => null,
    querySelectorAll: () => [],
  };
  bindMaxes(root, store, { current: { params: {} }, go: () => {} });
  const tap = (attr, dataset) => {
    const el = { dataset, closest: (sel) => (sel === `[${attr}]` ? el : null) };
    for (const fn of handlers.click) fn({ target: el, preventDefault() {}, stopPropagation() {} });
  };

  tap('data-val', { val: '-1' });
  assert.equal(store.get().ui.maxes.value, 20);
  tap('data-weight', { weight: '-1' });
  assert.equal(store.get().ui.maxes.weight, 15);
});
