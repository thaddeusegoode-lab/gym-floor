import test from 'node:test';
import assert from 'node:assert/strict';
import { PAIRINGS, LIFTS, CORE_POOL, CARDIO } from '../src/program.js';
import { workingWeight } from '../src/percent.js';
import { weekKey, ensureWeek } from '../src/week.js';
import { defaultState } from '../src/schema.js';
import { setMax } from '../src/maxes.js';
import {
  buildCards,
  startSession,
  activeRow,
  checkRow,
  uncheckRow,
  nudgeRow,
  skipCard,
  cardDone,
  advance,
  finishSession,
  touch,
  reconcileLive,
  lastSets,
  startCardio,
  pauseCardio,
  finishCardio,
  completeSession,
  setCardioMachine,
  recomputeRows,
  summaryFromSession,
  summaryFromLive,
  activeLive,
  leaveSession,
  jumpTo,
  lastStatusForSlot,
} from '../src/session.js';

const NOW = Date.UTC(2026, 10, 27, 12, 0, 0);

// ---------------------------------------------------------------------------
// buildCards
// ---------------------------------------------------------------------------

test('buildCards: chest-triceps yields 3 lift, 1 superset (6 rows, labeled), 1 cardio, 3 core cards', () => {
  const state = defaultState();
  const cards = buildCards(state, 'chest-triceps');

  assert.equal(cards.length, 8);
  assert.deepEqual(
    cards.map((c) => c.type),
    ['lift', 'lift', 'lift', 'superset', 'cardio', 'core', 'core', 'core']
  );

  const superset = cards[3];
  assert.equal(superset.rows.length, 6);
  assert.deepEqual(
    superset.rows.map((r) => r.label),
    ['1A', '1B', '2A', '2B', '3A', '3B']
  );
});

test('buildCards: lift card rows are labeled 1..n', () => {
  const state = defaultState();
  const cards = buildCards(state, 'chest-triceps');
  const benchCard = cards[0];
  assert.equal(benchCard.exerciseIds[0], 'barbell-bench-press');
  assert.deepEqual(
    benchCard.rows.map((r) => r.label),
    ['1', '2', '3', '4']
  );
});

test('buildCards: bench rows read 155 x 8 with seeded maxes (chest-back pairing)', () => {
  const state = defaultState();
  const cards = buildCards(state, 'chest-back');
  const benchCard = cards[0];
  assert.equal(benchCard.exerciseIds[0], 'barbell-bench-press');
  for (const row of benchCard.rows) {
    assert.equal(row.prescribedWeight, 155);
    assert.equal(row.prescribedReps, 8);
    assert.equal(row.weight, 155);
    assert.equal(row.reps, 8);
  }
});

test('buildCards: lift row weight matches workingWeight for seeded maxes', () => {
  const state = defaultState();
  const cards = buildCards(state, 'chest-triceps');
  const benchSpec = PAIRINGS.find((p) => p.id === 'chest-triceps').lifts[0];
  const expected = workingWeight({
    max: 205,
    reps: benchSpec.reps,
    step: LIFTS['barbell-bench-press'].step,
  });
  assert.equal(cards[0].rows[0].prescribedWeight, expected);
});

test('buildCards: core rows carry seconds with unit flag, reps rows with unit reps', () => {
  const state = defaultState();
  const cards = buildCards(state, 'chest-triceps');
  const coreCards = cards.slice(5);
  // sessions.length === 0 -> indices 0,1,2 of CORE_POOL -> plank, side-plank, mountain-climbers (seconds)
  for (let k = 0; k < 3; k++) {
    const entry = CORE_POOL[k];
    const card = coreCards[k];
    assert.equal(card.exerciseIds[0], entry.exerciseId);
    assert.equal(card.rows.length, entry.sets);
    const expectedUnit = 'seconds' in entry ? 'seconds' : 'reps';
    const expectedValue = expectedUnit === 'seconds' ? entry.seconds : entry.reps;
    for (const row of card.rows) {
      assert.equal(row.unit, expectedUnit);
      assert.equal(row.prescribedReps, expectedValue);
      assert.equal(row.prescribedWeight, null);
      assert.equal(row.weight, null);
    }
  }
});

test('buildCards: core rotation offsets by sessions.length * 3', () => {
  const state = { ...defaultState(), sessions: [{ sets: [] }, { sets: [] }] };
  const cards = buildCards(state, 'chest-triceps');
  const coreCards = cards.slice(5);
  for (let k = 0; k < 3; k++) {
    const expectedIdx = (2 * 3 + k) % CORE_POOL.length;
    assert.equal(coreCards[k].exerciseIds[0], CORE_POOL[expectedIdx].exerciseId);
  }
});

test('buildCards: cardio card has machine, cardioStartedAt null, cardioElapsedMs 0', () => {
  const state = defaultState();
  const cards = buildCards(state, 'chest-triceps');
  const cardio = cards[4];
  assert.equal(cardio.machine, state.cardioMachine);
  assert.equal(cardio.cardioStartedAt, null);
  assert.equal(cardio.cardioElapsedMs, 0);
  assert.equal(cardio.rows.length, 0);
});

test('buildCards does not mutate state', () => {
  const state = defaultState();
  const before = JSON.parse(JSON.stringify(state));
  buildCards(state, 'chest-triceps');
  assert.deepEqual(state, before);
});

// ---------------------------------------------------------------------------
// startSession
// ---------------------------------------------------------------------------

test('startSession: sets live.slotIndex and cardIndex 0', () => {
  const state = defaultState();
  const result = startSession(state, 2, NOW);
  assert.equal(activeLive(result).slotIndex, 2);
  assert.equal(activeLive(result).cardIndex, 0);
  assert.equal(activeLive(result).pairingId, state.week.slots[2].pairingId);
  assert.equal(activeLive(result).startedAt, NOW);
  assert.equal(activeLive(result).lastTouchedAt, NOW);
  assert.ok(Array.isArray(activeLive(result).cards));
});

test('startSession: a second workout starts alongside the first -- both stay in lives', () => {
  const state = defaultState();
  const first = startSession(state, 3, NOW);
  const second = startSession(first, 1, NOW + 1000);

  assert.deepEqual(Object.keys(second.lives).sort(), ['1', '3']);
  assert.equal(second.activeSlot, 1);
  assert.equal(activeLive(second).slotIndex, 1);
  assert.equal(second.lives[3], first.lives[3], 'the first session is untouched');
});

test('startSession: does not mutate input state', () => {
  const state = defaultState();
  const before = JSON.parse(JSON.stringify(state));
  startSession(state, 0, NOW);
  assert.deepEqual(state, before);
});

// ---------------------------------------------------------------------------
// activeRow / checkRow / uncheckRow
// ---------------------------------------------------------------------------

test('activeRow: first unchecked row, or null if all checked', () => {
  const state = startSession(defaultState(), 3, NOW); // slot 3 -> chest-triceps
  const card = activeLive(state).cards[0];
  assert.equal(activeRow(card), 0);

  let s = state;
  for (let i = 0; i < card.rows.length; i++) {
    s = checkRow(s, 0, i, NOW);
  }
  assert.equal(activeRow(activeLive(s).cards[0]), null);
});

test('checkRow: on a lift row sets restEndsAt === now + 90000', () => {
  const state = startSession(defaultState(), 3, NOW);
  const result = checkRow(state, 0, 0, NOW);
  const row = activeLive(result).cards[0].rows[0];
  assert.equal(row.checked, true);
  assert.equal(row.checkedAt, NOW);
  assert.equal(row.restEndsAt, NOW + 90000);
});

test('checkRow: touches live.lastTouchedAt', () => {
  const state = startSession(defaultState(), 3, NOW);
  const result = checkRow(state, 0, 0, NOW + 5000);
  assert.equal(activeLive(result).lastTouchedAt, NOW + 5000);
});

test('checkRow: on superset row 1A sets no restEndsAt, activeRow becomes 1', () => {
  const state = startSession(defaultState(), 3, NOW); // slot 3 -> chest-triceps
  const result = checkRow(state, 3, 0, NOW); // superset card, row 0 = "1A"
  const card = activeLive(result).cards[3];
  assert.equal(card.rows[0].label, '1A');
  assert.equal(card.rows[0].checked, true);
  assert.equal(card.rows[0].restEndsAt, null);
  assert.equal(activeRow(card), 1);
});

test('checkRow: on superset row 1B sets restEndsAt', () => {
  const state = startSession(defaultState(), 3, NOW);
  const afterA = checkRow(state, 3, 0, NOW);
  const result = checkRow(afterA, 3, 1, NOW + 1000);
  const row = activeLive(result).cards[3].rows[1];
  assert.equal(row.label, '1B');
  assert.equal(row.restEndsAt, NOW + 1000 + 90000);
});

test('uncheckRow: clears checked, checkedAt, restEndsAt', () => {
  const state = startSession(defaultState(), 3, NOW);
  const checked = checkRow(state, 0, 0, NOW);
  const result = uncheckRow(checked, 0, 0);
  const row = activeLive(result).cards[0].rows[0];
  assert.equal(row.checked, false);
  assert.equal(row.checkedAt, null);
  assert.equal(row.restEndsAt, null);
});

test('checkRow / uncheckRow do not mutate input state', () => {
  const state = startSession(defaultState(), 3, NOW);
  const before = JSON.parse(JSON.stringify(state));
  checkRow(state, 0, 0, NOW);
  assert.deepEqual(state, before);
});

// ---------------------------------------------------------------------------
// nudgeRow
// ---------------------------------------------------------------------------

test('nudgeRow: reps on a checked row changes reps and leaves prescribedReps', () => {
  const state = startSession(defaultState(), 3, NOW);
  const checked = checkRow(state, 0, 0, NOW);
  const result = nudgeRow(checked, 0, 0, 'reps', 1);
  const row = activeLive(result).cards[0].rows[0];
  assert.equal(row.reps, activeLive(checked).cards[0].rows[0].reps + 1);
  assert.equal(row.prescribedReps, activeLive(checked).cards[0].rows[0].prescribedReps);
});

test('nudgeRow: weight moves by the lift step and floors at the lift min', () => {
  const state = startSession(defaultState(), 3, NOW);
  const row0 = activeLive(state).cards[0].rows[0];
  const { step, min } = LIFTS[row0.exerciseId];
  const up = nudgeRow(state, 0, 0, 'weight', 1);
  assert.equal(activeLive(up).cards[0].rows[0].weight, row0.weight + step);

  // Drive weight down hard; it floors at the lightest the bar can be
  // loaded to (finding 8), not at one step.
  let s = state;
  for (let i = 0; i < 100; i++) {
    s = nudgeRow(s, 0, 0, 'weight', -1);
  }
  assert.equal(activeLive(s).cards[0].rows[0].weight, min);
});

test('nudgeRow: reps floors at 1', () => {
  const state = startSession(defaultState(), 3, NOW);
  let s = state;
  for (let i = 0; i < 100; i++) {
    s = nudgeRow(s, 0, 0, 'reps', -1);
  }
  assert.equal(activeLive(s).cards[0].rows[0].reps, 1);
});

test('nudgeRow: weight field on a null-weight row (core) is a no-op', () => {
  const state = startSession(defaultState(), 3, NOW);
  const coreCardIndex = 5;
  const result = nudgeRow(state, coreCardIndex, 0, 'weight', 1);
  assert.equal(result, state);
});

test('nudgeRow: reps allowed on a core row', () => {
  const state = startSession(defaultState(), 3, NOW);
  const coreCardIndex = 5;
  const before = activeLive(state).cards[coreCardIndex].rows[0].reps;
  const result = nudgeRow(state, coreCardIndex, 0, 'reps', 1);
  assert.equal(activeLive(result).cards[coreCardIndex].rows[0].reps, before + 1);
});

// ---------------------------------------------------------------------------
// skipCard / cardDone
// ---------------------------------------------------------------------------

test('skipCard: then cardDone is true', () => {
  const state = startSession(defaultState(), 3, NOW);
  const result = skipCard(state, 0, NOW);
  assert.equal(activeLive(result).cards[0].skipped, true);
  assert.equal(cardDone(activeLive(result).cards[0]), true);
  assert.equal(activeLive(result).lastTouchedAt, NOW);
});

test('cardDone: lift card false until every row checked, true after', () => {
  const state = startSession(defaultState(), 3, NOW);
  const card = activeLive(state).cards[0];
  assert.equal(cardDone(card), false);

  let s = state;
  for (let i = 0; i < card.rows.length; i++) {
    s = checkRow(s, 0, i, NOW);
  }
  assert.equal(cardDone(activeLive(s).cards[0]), true);
});

test('cardDone: cardio card depends on cardioDone, driven by startCardio/pauseCardio/finishCardio', () => {
  const state = startSession(defaultState(), 3, NOW);
  const cardioIndex = 4;
  assert.equal(cardDone(activeLive(state).cards[cardioIndex]), false);

  const started = startCardio(state, NOW);
  assert.equal(activeLive(started).cards[cardioIndex].cardioStartedAt, NOW);

  const paused = pauseCardio(started, NOW + 5000);
  assert.equal(activeLive(paused).cards[cardioIndex].cardioStartedAt, null);
  assert.equal(activeLive(paused).cards[cardioIndex].cardioElapsedMs, 5000);

  const resumed = startCardio(paused, NOW + 10000);
  const finished = finishCardio(resumed, NOW + 10000 + 60000);
  assert.equal(activeLive(finished).cards[cardioIndex].cardioDone, true);
  assert.equal(activeLive(finished).cards[cardioIndex].cardioElapsedMs, 5000 + 60000);
  assert.equal(cardDone(activeLive(finished).cards[cardioIndex]), true);
});

// ---------------------------------------------------------------------------
// advance
// ---------------------------------------------------------------------------

test('advance: increments cardIndex, capped at cards.length', () => {
  const state = startSession(defaultState(), 3, NOW);
  const total = activeLive(state).cards.length;
  let s = state;
  for (let i = 0; i < total + 3; i++) {
    s = advance(s);
  }
  assert.equal(activeLive(s).cardIndex, total);
});

// ---------------------------------------------------------------------------
// touch
// ---------------------------------------------------------------------------

test('touch: sets live.lastTouchedAt', () => {
  const state = startSession(defaultState(), 3, NOW);
  const result = touch(state, NOW + 12345);
  assert.equal(activeLive(result).lastTouchedAt, NOW + 12345);
});

test('touch: no-op when there is no live session', () => {
  const state = defaultState();
  const result = touch(state, NOW);
  assert.equal(result, state);
});

// ---------------------------------------------------------------------------
// finishSession
// ---------------------------------------------------------------------------

function checkEveryRow(state) {
  let s = state;
  activeLive(s).cards.forEach((card, ci) => {
    card.rows.forEach((_, ri) => {
      s = checkRow(s, ci, ri, NOW);
    });
  });
  return s;
}

test('finishSession: after checking everything marks the slot done and session done', () => {
  let state = startSession(defaultState(), 3, NOW);
  state = checkEveryRow(state);
  state = finishCardio(state, NOW + 1000);
  const result = finishSession(state, NOW + 2000);

  assert.equal(activeLive(result), null);
  assert.equal(result.sessions.length, 1);
  assert.equal(result.sessions[0].status, 'done');
  assert.equal(result.week.slots[3].doneSessionId, result.sessions[0].id);
});

test('finishSession: with one unskipped incomplete card yields partial and no slot done', () => {
  let state = startSession(defaultState(), 3, NOW);
  state = checkEveryRow(state);
  // Leave cardio incomplete (never finished).
  const result = finishSession(state, NOW + 2000);

  assert.equal(result.sessions[0].status, 'partial');
  assert.equal(result.week.slots[3].doneSessionId, null);
  assert.equal(activeLive(result), null);
});

test('finishSession: flattens checked rows into sets with checkedAt as `at`', () => {
  let state = startSession(defaultState(), 3, NOW);
  state = checkRow(state, 0, 0, NOW + 100);
  const result = finishSession(state, NOW + 2000);
  const benchSet = result.sessions[0].sets.find(
    (s) => s.exerciseId === 'barbell-bench-press' && s.setIndex === 0
  );
  assert.ok(benchSet);
  assert.equal(benchSet.at, NOW + 100);
  assert.equal(benchSet.sessionId, result.sessions[0].id);
});

test('finishSession: skipped card contributes one skip entry per exercise', () => {
  let state = startSession(defaultState(), 3, NOW);
  state = skipCard(state, 3, NOW); // superset card, two exerciseIds
  const result = finishSession(state, NOW + 2000);
  const skips = result.sessions[0].sets.filter((s) => s.skipped);
  const supersetExerciseIds = PAIRINGS.find((p) => p.id === 'chest-triceps').lifts
    .slice(3, 5)
    .map((l) => l.exerciseId);
  assert.deepEqual(
    skips.map((s) => s.exerciseId).sort(),
    [...supersetExerciseIds].sort()
  );
});

test('finishSession: records cardio machine and minutes', () => {
  let state = startSession(defaultState(), 3, NOW);
  state = startCardio(state, NOW);
  state = finishCardio(state, NOW + 20 * 60000);
  const result = finishSession(state, NOW + 20 * 60000 + 1000);
  assert.equal(result.sessions[0].cardio.machine, 'treadmill');
  assert.equal(result.sessions[0].cardio.minutes, 20);
  assert.equal(result.cardioMachine, 'treadmill');
});

test('finishSession: does not mutate input state', () => {
  let state = startSession(defaultState(), 3, NOW);
  state = checkRow(state, 0, 0, NOW);
  const before = JSON.parse(JSON.stringify(state));
  finishSession(state, NOW + 2000);
  assert.deepEqual(state, before);
});

// ---------------------------------------------------------------------------
// reconcileLive
// ---------------------------------------------------------------------------

test('reconcileLive: lastTouchedAt 7h ago produces a partial session and live === null', () => {
  const state = startSession(defaultState(), 3, NOW);
  const staleNow = NOW + 7 * 3600 * 1000;
  const result = reconcileLive(state, staleNow);

  assert.equal(activeLive(result), null);
  assert.equal(result.sessions.length, 1);
  assert.equal(result.sessions[0].status, 'partial');
  assert.equal(result.sessions[0].endedAt, NOW); // closed at lastTouchedAt, not `now`
});

test('reconcileLive: within 6h window returns state unchanged', () => {
  const state = startSession(defaultState(), 3, NOW);
  const result = reconcileLive(state, NOW + 1 * 3600 * 1000);
  assert.equal(result, state);
});

test('reconcileLive: no-op when there is no live session', () => {
  const state = defaultState();
  const result = reconcileLive(state, NOW);
  assert.equal(result, state);
});

// ---------------------------------------------------------------------------
// lastSets
// ---------------------------------------------------------------------------

test('lastSets: after reconcileLive returns the logged bench sets', () => {
  const state = startSession(defaultState(), 3, NOW);
  const checked = checkRow(state, 0, 0, NOW + 500);
  const staleNow = NOW + 7 * 3600 * 1000;
  const result = reconcileLive(checked, staleNow);

  const sets = lastSets(result, 'barbell-bench-press');
  assert.equal(sets.length, 1);
  assert.deepEqual(sets[0], {
    weight: activeLive(checked).cards[0].rows[0].weight,
    reps: activeLive(checked).cards[0].rows[0].reps,
  });
});

test('lastSets: [] when the lift has never been logged', () => {
  const state = defaultState();
  assert.deepEqual(lastSets(state, 'barbell-bench-press'), []);
});

test('lastSets: skips skip entries and orders by setIndex', () => {
  const state = {
    ...defaultState(),
    sessions: [
      {
        sets: [
          { exerciseId: 'barbell-bench-press', skipped: true, at: 1 },
          { exerciseId: 'barbell-bench-press', setIndex: 1, weight: 150, reps: 5, at: 2 },
          { exerciseId: 'barbell-bench-press', setIndex: 0, weight: 145, reps: 5, at: 3 },
        ],
      },
    ],
  };
  assert.deepEqual(lastSets(state, 'barbell-bench-press'), [
    { weight: 145, reps: 5 },
    { weight: 150, reps: 5 },
  ]);
});

test('lastSets: uses the most recent session that contains the slug', () => {
  const state = {
    ...defaultState(),
    sessions: [
      { sets: [{ exerciseId: 'barbell-bench-press', setIndex: 0, weight: 100, reps: 5, at: 1 }] },
      { sets: [{ exerciseId: 'barbell-back-squat', setIndex: 0, weight: 200, reps: 5, at: 2 }] },
      { sets: [{ exerciseId: 'barbell-bench-press', setIndex: 0, weight: 160, reps: 5, at: 3 }] },
    ],
  };
  assert.deepEqual(lastSets(state, 'barbell-bench-press'), [{ weight: 160, reps: 5 }]);
});

// ---------------------------------------------------------------------------
// Review Focus: a live session that spans a week rollover still marks the
// slot in the reset week, by stable slotIndex, not by a stale key.
// ---------------------------------------------------------------------------

test('Review Focus: live started W48, finished in W49, marks the slot in the reset week', () => {
  const startedAt = new Date(2026, 10, 29, 22, 0, 0).getTime(); // Sun Nov 29 2026 22:00 local
  const finishedAt = new Date(2026, 10, 30, 0, 30, 0).getTime(); // Mon Nov 30 2026 00:30 local

  const startKey = weekKey(new Date(startedAt));
  const finishKey = weekKey(new Date(finishedAt));
  assert.notEqual(startKey, finishKey); // sanity: the rollover actually happened

  let state = startSession(defaultState(), 3, startedAt);
  assert.equal(activeLive(state).weekKey, startKey);

  state = checkEveryRow(state);
  state = finishCardio(state, startedAt + 1000);
  const result = finishSession(state, finishedAt);

  assert.equal(result.week.key, finishKey);
  assert.equal(result.sessions[0].status, 'done');
  assert.equal(result.week.slots[3].doneSessionId, result.sessions[0].id);
});

// ---------------------------------------------------------------------------
// setCardioMachine
// ---------------------------------------------------------------------------

test('setCardioMachine: sets the cardio card machine when valid', () => {
  const state = startSession(defaultState(), 3, NOW);
  const cardioIndex = 4;
  const result = setCardioMachine(state, cardioIndex, 'bike');
  assert.equal(activeLive(result).cards[cardioIndex].machine, 'bike');
});

test('setCardioMachine: invalid machine leaves state unchanged', () => {
  const state = startSession(defaultState(), 3, NOW);
  const cardioIndex = 4;
  const result = setCardioMachine(state, cardioIndex, 'rowing-machine');
  assert.equal(result, state);
});

test('setCardioMachine: only CARDIO.machines values are accepted', () => {
  const state = startSession(defaultState(), 3, NOW);
  const cardioIndex = 4;
  for (const machine of CARDIO.machines) {
    const result = setCardioMachine(state, cardioIndex, machine);
    assert.equal(activeLive(result).cards[cardioIndex].machine, machine);
  }
});

// ---------------------------------------------------------------------------
// completeSession
// ---------------------------------------------------------------------------

test('completeSession: returns state unchanged if there is no live session', () => {
  const state = defaultState();
  const result = completeSession(state, NOW);
  assert.equal(result, state);
});

// ---------------------------------------------------------------------------
// recomputeRows
// ---------------------------------------------------------------------------

test('recomputeRows: checked rows keep their old weight; unchecked rows for the slug read the new max', () => {
  let state = startSession(defaultState(), 3, NOW);
  const benchCardIndex = 0;
  state = checkRow(state, benchCardIndex, 0, NOW);
  const oldWeight = activeLive(state).cards[benchCardIndex].rows[0].weight;

  state = setMax(state, 'barbell-bench-press', 225);
  state = recomputeRows(state, 'barbell-bench-press');

  const rows = activeLive(state).cards[benchCardIndex].rows;
  assert.equal(rows[0].checked, true);
  assert.equal(rows[0].weight, oldWeight);

  const expected = workingWeight({
    max: 225,
    reps: rows[1].prescribedReps,
    step: LIFTS['barbell-bench-press'].step,
    adjust: state.adjusts['barbell-bench-press'] || 0,
  });
  for (let i = 1; i < rows.length; i++) {
    assert.equal(rows[i].checked, false);
    assert.equal(rows[i].weight, expected);
    assert.equal(rows[i].prescribedWeight, expected);
  }
});

test('recomputeRows: returns state unchanged if there is no live session', () => {
  const state = defaultState();
  const result = recomputeRows(state, 'barbell-bench-press');
  assert.equal(result, state);
});

test('completeSession: finishSession then applyProgression -- every set hit steps bench up by its 5lb step', () => {
  let state = startSession(defaultState(), 3, NOW);
  state = checkEveryRow(state);
  state = finishCardio(state, NOW + 1000);

  const result = completeSession(state, NOW + 2000);

  assert.equal(result.sessions.length, 1);
  assert.equal(activeLive(result), null);
  assert.equal(result.week.slots[3].doneSessionId, result.sessions[0].id);
  assert.equal(result.adjusts['barbell-bench-press'], 5);
});

// ---------------------------------------------------------------------------
// Unknown pairingId tolerance (finding 2).
// ---------------------------------------------------------------------------

test('summaryFromSession: an unknown pairingId reads "Unknown workout" instead of throwing', () => {
  const session = {
    id: 's-x',
    startedAt: 1000,
    endedAt: 2000,
    pairingId: 'legs-and-vibes',
    slotIndex: 0,
    programVersion: 1,
    status: 'partial',
    cards: [],
    sets: [],
    cardio: { machine: 'treadmill', minutes: 0 },
  };
  assert.equal(summaryFromSession(session).pairingLabel, 'Unknown workout');
});

// ---------------------------------------------------------------------------
// reconcileLive across a week rollover (finding 4). It used to pass
// lastTouchedAt as `now` into finishSession, so ensureWeek re-keyed the
// week back to the stale session's week and progression never ran.
// ---------------------------------------------------------------------------

test('reconcileLive: a stale session closed after the week rolled over keeps the NEW week key', () => {
  const touchedAt = new Date(2026, 10, 29, 22, 0, 0).getTime(); // Sun Nov 29 2026 22:00 local
  const bootAt = new Date(2026, 10, 30, 8, 0, 0).getTime(); // Mon Nov 30 2026 08:00 local
  const staleKey = weekKey(new Date(touchedAt));
  const newKey = weekKey(new Date(bootAt));
  assert.notEqual(staleKey, newKey); // sanity: the rollover actually happened

  let state = startSession(defaultState(), 3, touchedAt);
  state = checkEveryRow(state);
  state = finishCardio(state, touchedAt);
  state = touch(state, touchedAt);

  const result = reconcileLive(state, bootAt);

  assert.equal(activeLive(result), null);
  assert.equal(result.week.key, newKey, 'the week must not regress to the stale session key');
  assert.equal(result.sessions.at(-1).endedAt, touchedAt, 'closed at lastTouchedAt');
});

test('reconcileLive: a stale session that qualifies as done still applies progression', () => {
  const touchedAt = new Date(2026, 10, 29, 22, 0, 0).getTime();
  const bootAt = new Date(2026, 10, 30, 8, 0, 0).getTime();

  let state = startSession(defaultState(), 3, touchedAt);
  state = checkEveryRow(state);
  state = finishCardio(state, touchedAt);
  state = touch(state, touchedAt);

  const result = reconcileLive(state, bootAt);

  assert.equal(result.sessions.at(-1).status, 'done');
  assert.equal(
    result.adjusts['barbell-bench-press'],
    LIFTS['barbell-bench-press'].step,
    'every bench set hit, so the earned offset rises one step'
  );
});

test('reconcileLive: a stale session never marks a slot in the NEW week', () => {
  const touchedAt = new Date(2026, 10, 29, 22, 0, 0).getTime();
  const bootAt = new Date(2026, 10, 30, 8, 0, 0).getTime();

  let state = startSession(defaultState(), 3, touchedAt);
  state = checkEveryRow(state);
  state = finishCardio(state, touchedAt);
  state = touch(state, touchedAt);

  const result = reconcileLive(state, bootAt);

  assert.equal(
    result.week.slots[3].doneSessionId,
    null,
    'the session belonged to last week; this week starts clean'
  );
});

test('reconcileLive: inside the same week a stale done session marks the slot as before', () => {
  const touchedAt = new Date(2026, 10, 30, 8, 0, 0).getTime(); // Mon Nov 30 08:00
  const bootAt = new Date(2026, 10, 30, 20, 0, 0).getTime(); // Mon Nov 30 20:00, 12h later

  let state = startSession(defaultState(), 3, touchedAt);
  state = checkEveryRow(state);
  state = finishCardio(state, touchedAt);
  state = touch(state, touchedAt);

  const result = reconcileLive(state, bootAt);

  assert.equal(result.sessions.at(-1).status, 'done');
  assert.equal(result.week.slots[3].doneSessionId, result.sessions.at(-1).id);
});

test('reconcileLive: a stale partial session applies no progression', () => {
  const touchedAt = new Date(2026, 10, 30, 8, 0, 0).getTime();
  const bootAt = new Date(2026, 10, 30, 20, 0, 0).getTime();

  let state = startSession(defaultState(), 3, touchedAt);
  state = checkRow(state, 0, 0, touchedAt);
  state = touch(state, touchedAt);

  const result = reconcileLive(state, bootAt);

  assert.equal(result.sessions.at(-1).status, 'partial');
  assert.deepEqual(result.adjusts, {});
});

test('finishSession: an explicit endedAt is used for the session record', () => {
  let state = startSession(defaultState(), 3, NOW);
  state = checkRow(state, 0, 0, NOW + 100);
  const result = finishSession(state, NOW + 5000, NOW + 2000);

  assert.equal(result.sessions[0].endedAt, NOW + 2000);
});

// ---------------------------------------------------------------------------
// Skip after checking rows (finding 10). Those sets happened; discarding
// them lost real work, and the skip's `at` was finish time rather than when
// Henry actually skipped.
// ---------------------------------------------------------------------------

test('skipCard: records skippedAt', () => {
  const state = startSession(defaultState(), 3, NOW);
  const result = skipCard(state, 0, NOW + 1000);

  assert.equal(activeLive(result).cards[0].skipped, true);
  assert.equal(activeLive(result).cards[0].skippedAt, NOW + 1000);
});

test('finishSession: a card skipped after one checked row keeps that row and dates the skip at skippedAt', () => {
  let state = startSession(defaultState(), 3, NOW);
  const checkedAt = NOW + 1000;
  const skippedAt = NOW + 2000;
  state = checkRow(state, 0, 0, checkedAt);
  state = skipCard(state, 0, skippedAt);

  const result = finishSession(state, NOW + 90000);
  const benchSets = result.sessions[0].sets.filter(
    (s) => s.exerciseId === 'barbell-bench-press'
  );

  const logged = benchSets.filter((s) => !s.skipped);
  assert.equal(logged.length, 1, 'the checked bench row must survive the skip');
  assert.equal(logged[0].setIndex, 0);
  assert.equal(logged[0].at, checkedAt);

  const skips = benchSets.filter((s) => s.skipped);
  assert.equal(skips.length, 1);
  assert.equal(skips[0].at, skippedAt, 'the skip is dated when it happened, not at finish');
});

test('applyProgression: a card skipped after checked rows still feeds nothing into progression', () => {
  let state = startSession(defaultState(), 3, NOW);
  state = checkEveryRow(state);
  state = skipCard(state, 0, NOW + 2000);
  state = finishCardio(state, NOW + 2000);

  const result = completeSession(state, NOW + 90000);

  assert.equal(result.adjusts['barbell-bench-press'], undefined);
});

// ---------------------------------------------------------------------------
// Stored session size (finding 7). `cards` kept every row, duplicating
// `sets` -- a finished session was ~10 KB, and a year of training would
// have run into iOS Safari's storage limits.
// ---------------------------------------------------------------------------

function finishedSession() {
  let state = startSession(defaultState(), 3, NOW);
  state = checkEveryRow(state);
  state = finishCardio(state, NOW + 1000);
  return finishSession(state, NOW + 2000).sessions[0];
}

test('finishSession: the stored cards are slim -- type, exerciseIds, skipped, skippedAt, no rows', () => {
  const session = finishedSession();

  for (const card of session.cards) {
    assert.deepEqual(
      Object.keys(card).sort(),
      ['exerciseIds', 'skipped', 'skippedAt', 'type'],
      `unexpected keys on a stored ${card.type} card: ${Object.keys(card).join(',')}`
    );
  }
});

test('finishSession: a full finished session serializes well under 5 KB', () => {
  const session = finishedSession();
  const bytes = JSON.stringify(session).length;

  // 25 logged sets at the spec's set shape are ~4 KB on their own; the
  // point of the fix is that `cards` no longer duplicates them (the same
  // session was 10,072 bytes before).
  assert.ok(bytes < 5000, `expected under 5000 bytes, got ${bytes}`);
  assert.ok(JSON.stringify(session.cards).length < 800, 'slim cards should be a rounding error');
});

test('finishSession: a skipped card stays slim and keeps its skippedAt', () => {
  let state = startSession(defaultState(), 3, NOW);
  state = skipCard(state, 0, NOW + 1000);
  const session = finishSession(state, NOW + 2000).sessions[0];

  assert.equal(session.cards[0].skipped, true);
  assert.equal(session.cards[0].skippedAt, NOW + 1000);
  assert.equal(session.cards[0].rows, undefined);
});

test('summaryFromSession: tallies sets and pounds moved from `sets`, not from card rows', () => {
  const session = finishedSession();
  const summary = summaryFromSession(session);

  const expectedSets = session.sets.filter((s) => !s.skipped).length;
  const expectedLb = session.sets
    .filter((s) => !s.skipped && typeof s.weight === 'number')
    .reduce((sum, s) => sum + s.weight * s.reps, 0);

  assert.equal(summary.status, 'done');
  assert.equal(summary.sets, expectedSets);
  assert.equal(summary.lbMoved, expectedLb);
  assert.equal(summary.durationMs, session.endedAt - session.startedAt);
});

// ---------------------------------------------------------------------------
// Per-lift minimum loadable weight (finding 8).
// ---------------------------------------------------------------------------

test('buildCards: with default maxes a lift row prescribes at least the lift min, or nothing', () => {
  const state = defaultState();
  for (const pairing of PAIRINGS) {
    const cards = buildCards(state, pairing.id);
    for (const card of cards) {
      if (card.type !== 'lift' && card.type !== 'superset') continue;
      for (const row of card.rows) {
        const min = LIFTS[row.exerciseId].min;
        assert.ok(
          row.prescribedWeight === null || row.prescribedWeight >= min,
          `${pairing.id}/${row.exerciseId}: ${row.prescribedWeight} < min ${min}`
        );
      }
    }
  }
});

test('buildCards: a skull crusher target under the empty bar prescribes no weight', () => {
  // chest-triceps' superset B half is barbell-skull-crusher at 12 reps: 65%
  // of an estimated 50 is 32.5 lb, which a 45 lb bar cannot be loaded to.
  const cards = buildCards(defaultState(), 'chest-triceps');
  const row = cards[3].rows.find((r) => r.exerciseId === 'barbell-skull-crusher');

  assert.ok(row, 'expected a skull crusher row in the superset');
  assert.equal(row.prescribedWeight, null);
  assert.equal(row.aim, 30);
});

test('nudgeRow: weight floors at the lift min, not at one step', () => {
  // A 100 lb max prescribes 65 on the bar (see below-minimum.test.js for
  // rows the bar is too heavy for).
  let state = startSession(setMax(defaultState(), 'barbell-skull-crusher', 100), 3, NOW);
  // Walk the skull crusher row down hard; it must stop at 45, not 5.
  const rowIndex = activeLive(state).cards[3].rows.findIndex(
    (r) => r.exerciseId === 'barbell-skull-crusher'
  );
  for (let i = 0; i < 40; i++) {
    state = nudgeRow(state, 3, rowIndex, 'weight', -1);
  }

  assert.equal(activeLive(state).cards[3].rows[rowIndex].weight, LIFTS['barbell-skull-crusher'].min);
});

test('recomputeRows: a tiny max prescribes nothing rather than the lift min', () => {
  let state = startSession(defaultState(), 3, NOW);
  state = setMax(state, 'barbell-bench-press', 50);
  state = recomputeRows(state, 'barbell-bench-press');

  for (const row of activeLive(state).cards[0].rows) {
    assert.equal(row.prescribedWeight, null);
    assert.equal(row.weight, null);
    assert.equal(row.aim, 40);
  }
});

// ---------------------------------------------------------------------------
// Several workouts at once (1.2.0). One live session no longer locks the
// other six: `lives` holds one in-progress session per slot and
// `activeSlot` names whichever the session screen has open.
// ---------------------------------------------------------------------------

test('activeLive: null when no slot is open, the open session when one is', () => {
  const state = defaultState();
  assert.equal(activeLive(state), null);

  const started = startSession(state, 3, NOW);
  assert.equal(activeLive(started), started.lives[3]);

  assert.equal(activeLive({ ...started, activeSlot: null }), null);
});

test('startSession: starting slot 1 while slot 3 is in progress keeps both and opens slot 1', () => {
  let state = startSession(defaultState(), 3, NOW);
  state = checkRow(state, 0, 0, NOW + 1000);
  state = startSession(state, 1, NOW + 2000);

  assert.deepEqual(Object.keys(state.lives).sort(), ['1', '3']);
  assert.equal(state.activeSlot, 1);
  assert.equal(activeLive(state).slotIndex, 1);
  assert.equal(activeLive(state).cardIndex, 0);
  assert.equal(state.lives[3].cards[0].rows[0].checked, true, 'slot 3 keeps its checked set');
});

test('leaveSession: closes the screen, not the session -- lives is untouched', () => {
  let state = startSession(defaultState(), 3, NOW);
  state = advance(state);
  const left = leaveSession(state);

  assert.equal(left.activeSlot, null);
  assert.equal(activeLive(left), null);
  assert.deepEqual(Object.keys(left.lives), ['3']);
  assert.equal(left.lives[3].cardIndex, 1);
});

test('startSession: re-starting an in-progress slot resumes it with its cardIndex intact', () => {
  let state = startSession(defaultState(), 3, NOW);
  state = advance(advance(state));
  const id = activeLive(state).id;
  state = leaveSession(state);

  const resumed = startSession(state, 3, NOW + 60000);

  assert.equal(resumed.activeSlot, 3);
  assert.equal(activeLive(resumed).cardIndex, 2, 'resume does not rewind to card 0');
  assert.equal(activeLive(resumed).id, id, 'resume does not rebuild the session');
  assert.equal(Object.keys(resumed.lives).length, 1);
});

test('startSession: resuming from Home while another slot is open just switches the open slot', () => {
  let state = startSession(defaultState(), 3, NOW);
  state = advance(state);
  state = startSession(state, 1, NOW + 1000);
  const back = startSession(state, 3, NOW + 2000);

  assert.equal(back.activeSlot, 3);
  assert.equal(activeLive(back).cardIndex, 1);
  assert.deepEqual(Object.keys(back.lives).sort(), ['1', '3']);
});

test('jumpTo: moves the open session to any card, clamped to 0..cards.length', () => {
  const state = startSession(defaultState(), 3, NOW);
  const total = activeLive(state).cards.length;

  assert.equal(activeLive(jumpTo(state, 5, NOW + 10)).cardIndex, 5);
  assert.equal(activeLive(jumpTo(state, 0, NOW + 10)).cardIndex, 0);
  assert.equal(activeLive(jumpTo(state, -4, NOW + 10)).cardIndex, 0);
  assert.equal(activeLive(jumpTo(state, total + 9, NOW + 10)).cardIndex, total);
  assert.equal(activeLive(jumpTo(state, 2, NOW + 10)).lastTouchedAt, NOW + 10, 'jumping touches');
});

test('jumpTo: allowed onto a done card and onto a skipped one', () => {
  let state = startSession(defaultState(), 3, NOW);
  state = skipCard(state, 1, NOW + 100);
  state = jumpTo(state, 7, NOW + 200);
  const back = jumpTo(state, 1, NOW + 300);

  assert.equal(activeLive(back).cardIndex, 1);
  assert.equal(activeLive(back).cards[1].skipped, true);
});

test('jumpTo: no-op with no session open', () => {
  const state = defaultState();
  assert.equal(jumpTo(state, 3, NOW), state);
});

test('finishSession: removes only the open session, leaving the other in progress', () => {
  let state = startSession(defaultState(), 3, NOW);
  state = startSession(state, 1, NOW + 1000);
  state = checkEveryRow(state);
  state = finishCardio(state, NOW + 2000);

  const result = finishSession(state, NOW + 3000);

  assert.equal(result.activeSlot, null);
  assert.deepEqual(Object.keys(result.lives), ['3'], 'slot 3 is still in progress');
  assert.equal(result.sessions.length, 1);
  assert.equal(result.sessions[0].slotIndex, 1);
  assert.equal(result.week.slots[1].doneSessionId, result.sessions[0].id);
  assert.equal(result.week.slots[3].doneSessionId, null);
});

test('reconcileLive: closes only the stale session of two, keeping the fresh one', () => {
  const staleAt = NOW;
  const freshAt = NOW + 7 * 3600 * 1000;

  let state = startSession(defaultState(), 3, staleAt); // last touched at NOW
  state = startSession(state, 1, freshAt); // last touched 7h later

  const result = reconcileLive(state, freshAt + 1000);

  assert.deepEqual(Object.keys(result.lives), ['1'], 'the fresh session survives');
  assert.equal(result.activeSlot, 1, 'the open slot is still open');
  assert.equal(result.sessions.length, 1);
  assert.equal(result.sessions[0].slotIndex, 3);
  assert.equal(result.sessions[0].status, 'partial');
  assert.equal(result.sessions[0].endedAt, staleAt);
});

test('reconcileLive: a stale session that is also the open one clears activeSlot', () => {
  let state = startSession(defaultState(), 3, NOW);
  const result = reconcileLive(state, NOW + 7 * 3600 * 1000);

  assert.equal(result.activeSlot, null);
  assert.deepEqual(result.lives, {});
});

test('reconcileLive: two stale sessions both close, newest-touched last', () => {
  let state = startSession(defaultState(), 3, NOW);
  state = startSession(state, 1, NOW + 60000);
  state = leaveSession(state);

  const result = reconcileLive(state, NOW + 9 * 3600 * 1000);

  assert.deepEqual(result.lives, {});
  assert.equal(result.activeSlot, null);
  assert.equal(result.sessions.length, 2);
  assert.deepEqual(result.sessions.map((s) => s.slotIndex).sort(), [1, 3]);
});

test('reconcileLive: no sessions at all returns state unchanged', () => {
  const state = defaultState();
  assert.equal(reconcileLive(state, NOW), state);
});

test('touch / checkRow / skipCard write to the open session only', () => {
  let state = startSession(defaultState(), 3, NOW);
  state = startSession(state, 1, NOW + 1000);

  const slot3Before = state.lives[3];
  state = checkRow(state, 0, 0, NOW + 2000);
  state = skipCard(state, 2, NOW + 3000);
  state = touch(state, NOW + 4000);

  assert.equal(state.lives[3], slot3Before, 'slot 3 is byte-for-byte untouched');
  assert.equal(state.lives[1].cards[0].rows[0].checked, true);
  assert.equal(state.lives[1].cards[2].skipped, true);
  assert.equal(state.lives[1].lastTouchedAt, NOW + 4000);
});

test('recomputeRows: only the open session is repriced', () => {
  let state = startSession(defaultState(), 3, NOW); // chest-triceps: bench on card 0
  const slot3Before = state.lives[3];
  state = startSession(state, 0, NOW + 1000);

  const next = recomputeRows(setMax(state, 'barbell-bench-press', 305), 'barbell-bench-press');

  assert.equal(next.lives[3], slot3Before, 'the backgrounded session keeps its weights');
});

// ---------------------------------------------------------------------------
// lastStatusForSlot (F4): a session saved as partial clears `lives` and
// never sets `doneSessionId`, so Home had nothing to read and said the
// slot was untouched -- "Open workout 3", counter unchanged. This is the
// third state, derived from the week's own session records.
// ---------------------------------------------------------------------------

test('lastStatusForSlot: null for a slot with nothing logged this week', () => {
  const state = startSession(defaultState(), 3, NOW);
  assert.equal(lastStatusForSlot(state, 3), null);
  assert.equal(lastStatusForSlot(state, 0), null);
});

test('lastStatusForSlot: partial after a session saved as partial, and only for that slot', () => {
  let state = startSession(defaultState(), 3, NOW);
  state = checkRow(state, 0, 0, NOW);
  state = finishSession(state, NOW + 2000);

  assert.equal(state.sessions[0].status, 'partial');
  assert.equal(lastStatusForSlot(state, 3), 'partial');
  assert.equal(lastStatusForSlot(state, 4), null, 'another slot is untouched');
  assert.equal(state.week.slots[3].doneSessionId, null, 'a partial never marks the slot done');
});

test('lastStatusForSlot: done once the slot is finished properly', () => {
  let state = startSession(defaultState(), 3, NOW);
  state = checkEveryRow(state);
  state = finishCardio(state, NOW + 1000);
  state = finishSession(state, NOW + 2000);

  assert.equal(lastStatusForSlot(state, 3), 'done');
});

test('lastStatusForSlot: the most recent session this week wins', () => {
  let state = startSession(defaultState(), 3, NOW);
  state = checkRow(state, 0, 0, NOW);
  state = finishSession(state, NOW + 2000);
  assert.equal(lastStatusForSlot(state, 3), 'partial');

  // Back to the same slot later the same week, finished properly.
  state = startSession(state, 3, NOW + 3000);
  state = checkEveryRow(state);
  state = finishCardio(state, NOW + 4000);
  state = finishSession(state, NOW + 5000);

  assert.equal(state.sessions.length, 2);
  assert.equal(lastStatusForSlot(state, 3), 'done', 'the later record is the one Home shows');
});

test('lastStatusForSlot: last week\'s partial does not follow the slot into this week', () => {
  const lastWeek = NOW - 7 * 86400000;
  let state = startSession(defaultState(new Date(lastWeek)), 3, lastWeek);
  state = checkRow(state, 0, 0, lastWeek);
  state = finishSession(state, lastWeek + 2000);
  assert.equal(lastStatusForSlot(state, 3), 'partial');

  // Monday rolls the week over: the slate is clean again.
  const rolled = ensureWeek(state, new Date(NOW));
  assert.notEqual(rolled.week.key, weekKey(new Date(lastWeek)));
  assert.equal(lastStatusForSlot(rolled, 3), null);
});

// ---------------------------------------------------------------------------
// F29 (P3): the Done screen never said how many exercises were skipped.
// ---------------------------------------------------------------------------

test('summaryFromLive / summaryFromSession: both count the skipped cards', () => {
  let state = startSession(defaultState(), 3, NOW);
  state = skipCard(state, 1, NOW + 1000);
  state = skipCard(state, 6, NOW + 2000);

  assert.equal(summaryFromLive(activeLive(state), NOW + 3000).skipped, 2);

  const finished = finishSession(state, NOW + 4000);
  assert.equal(summaryFromSession(finished.sessions[0]).skipped, 2);
});

test('summaryFromLive: nothing skipped counts zero', () => {
  const state = startSession(defaultState(), 3, NOW);
  assert.equal(summaryFromLive(activeLive(state), NOW + 1000).skipped, 0);
});
