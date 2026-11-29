import { PAIRINGS, LIFTS, CORE_POOL, CARDIO, PROGRAM_VERSION } from './program.js';
import { workingWeight } from './percent.js';
import { resolveMax } from './maxes.js';
import { ensureWeek } from './week.js';
import { applyProgression } from './progression.js';

const REST_MS = 90000;
const RECONCILE_MS = 6 * 60 * 60 * 1000;

// ---------------------------------------------------------------------------
// Row / card builders
// ---------------------------------------------------------------------------

function makeRow({ exerciseId, setIndex, label, prescribedWeight, prescribedReps, unit }) {
  const row = {
    exerciseId,
    setIndex,
    label,
    prescribedWeight,
    prescribedReps,
    weight: prescribedWeight,
    reps: prescribedReps,
    checked: false,
    checkedAt: null,
    restEndsAt: null,
  };
  if (unit) {
    row.unit = unit;
  }
  return row;
}

function liftWeight(state, exerciseId, reps) {
  const lift = LIFTS[exerciseId];
  const { max } = resolveMax(state, exerciseId);
  return workingWeight({
    max,
    reps,
    step: lift.step,
    adjust: state.adjusts[exerciseId] || 0,
    min: lift.min,
  });
}

function buildLiftCard(state, liftSpec) {
  const { exerciseId, sets, reps } = liftSpec;
  const weight = liftWeight(state, exerciseId, reps);
  const rows = [];
  for (let i = 0; i < sets; i++) {
    rows.push(
      makeRow({
        exerciseId,
        setIndex: i,
        label: String(i + 1),
        prescribedWeight: weight,
        prescribedReps: reps,
      })
    );
  }
  return { type: 'lift', exerciseIds: [exerciseId], rows, skipped: false, skippedAt: null };
}

function buildSupersetCard(state, liftA, liftB) {
  const pairCount = Math.min(liftA.sets, liftB.sets);
  const weightA = liftWeight(state, liftA.exerciseId, liftA.reps);
  const weightB = liftWeight(state, liftB.exerciseId, liftB.reps);
  const rows = [];
  for (let i = 0; i < pairCount; i++) {
    rows.push(
      makeRow({
        exerciseId: liftA.exerciseId,
        setIndex: i,
        label: `${i + 1}A`,
        prescribedWeight: weightA,
        prescribedReps: liftA.reps,
      })
    );
    rows.push(
      makeRow({
        exerciseId: liftB.exerciseId,
        setIndex: i,
        label: `${i + 1}B`,
        prescribedWeight: weightB,
        prescribedReps: liftB.reps,
      })
    );
  }
  return {
    type: 'superset',
    exerciseIds: [liftA.exerciseId, liftB.exerciseId],
    rows,
    skipped: false,
    skippedAt: null,
  };
}

function cardioMachineFor(state) {
  return CARDIO.machines.includes(state.cardioMachine) ? state.cardioMachine : CARDIO.machines[0];
}

function buildCardioCard(state) {
  return {
    type: 'cardio',
    exerciseIds: [],
    rows: [],
    skipped: false,
    skippedAt: null,
    machine: cardioMachineFor(state),
    cardioStartedAt: null,
    cardioElapsedMs: 0,
    cardioDone: false,
  };
}

function buildCoreCard(entry) {
  const unit = 'seconds' in entry ? 'seconds' : 'reps';
  const value = unit === 'seconds' ? entry.seconds : entry.reps;
  const rows = [];
  for (let i = 0; i < entry.sets; i++) {
    rows.push(
      makeRow({
        exerciseId: entry.exerciseId,
        setIndex: i,
        label: String(i + 1),
        prescribedWeight: null,
        prescribedReps: value,
        unit,
      })
    );
  }
  return { type: 'core', exerciseIds: [entry.exerciseId], rows, skipped: false, skippedAt: null };
}

/**
 * Builds the ordered list of cards for a session: 3 lift cards, 1 superset
 * card (lifts[3] vs lifts[4]), 1 cardio card, 3 core cards (rotating through
 * CORE_POOL by how many sessions have been logged so far).
 *
 * @param {object} state
 * @param {string} pairingId
 * @returns {object[]} cards
 */
export function buildCards(state, pairingId) {
  const pairing = PAIRINGS.find((p) => p.id === pairingId);
  const cards = [];
  for (let i = 0; i < 3; i++) {
    cards.push(buildLiftCard(state, pairing.lifts[i]));
  }
  cards.push(buildSupersetCard(state, pairing.lifts[3], pairing.lifts[4]));
  cards.push(buildCardioCard(state));
  for (let k = 0; k < 3; k++) {
    const idx = (state.sessions.length * 3 + k) % CORE_POOL.length;
    cards.push(buildCoreCard(CORE_POOL[idx]));
  }
  return cards;
}

// ---------------------------------------------------------------------------
// Live session lifecycle
// ---------------------------------------------------------------------------

/**
 * Starts a new live session for the given slot. Returns `state` unchanged
 * if a live session is already in progress (the UI should resume instead).
 *
 * @param {object} state
 * @param {number} slotIndex
 * @param {number} now - ms timestamp
 * @returns {object} new state
 */
export function startSession(state, slotIndex, now) {
  if (state.live) {
    // Deliberately before ensureWeek: a live session mid-week-rollover
    // must not have its week reset out from under it here. finishSession
    // runs ensureWeek when it closes, which is where the rollover lands.
    return state;
  }
  const ensured = ensureWeek(state, new Date(now));
  const slot = ensured.week.slots[slotIndex];
  const cards = buildCards(ensured, slot.pairingId);
  const live = {
    id: 's' + now,
    startedAt: now,
    lastTouchedAt: now,
    pairingId: slot.pairingId,
    slotIndex,
    programVersion: PROGRAM_VERSION,
    weekKey: ensured.week.key,
    cardIndex: 0,
    cards,
  };
  return { ...ensured, live };
}

/**
 * Index of the first unchecked row in a card, or null if every row is
 * checked. Purely derived -- never stored.
 */
export function activeRow(card) {
  const idx = card.rows.findIndex((r) => !r.checked);
  return idx === -1 ? null : idx;
}

function updateLiveCard(state, cardIndex, updater) {
  const cards = state.live.cards.map((card, ci) => (ci === cardIndex ? updater(card) : card));
  return { ...state, live: { ...state.live, cards } };
}

/**
 * Marks a row checked, stamping `checkedAt` and (except for the "A" half
 * of a superset row) a 90s `restEndsAt`. Touches the live session.
 */
export function checkRow(state, cardIndex, rowIndex, now) {
  const next = updateLiveCard(state, cardIndex, (card) => {
    const rows = card.rows.map((row, ri) => {
      if (ri !== rowIndex) return row;
      const isSupersetA = card.type === 'superset' && row.label.endsWith('A');
      return {
        ...row,
        checked: true,
        checkedAt: now,
        restEndsAt: isSupersetA ? null : now + REST_MS,
      };
    });
    return { ...card, rows };
  });
  return { ...next, live: { ...next.live, lastTouchedAt: now } };
}

/**
 * Clears a row's checked state back to unchecked.
 */
export function uncheckRow(state, cardIndex, rowIndex) {
  return updateLiveCard(state, cardIndex, (card) => {
    const rows = card.rows.map((row, ri) =>
      ri !== rowIndex ? row : { ...row, checked: false, checkedAt: null, restEndsAt: null }
    );
    return { ...card, rows };
  });
}

/**
 * Nudges a row's weight or reps by one unit (weight by the lift's step,
 * reps by one). Allowed on checked rows. Nudging weight on a row whose
 * weight is null (core/cardio rows have none) is a no-op.
 *
 * @param {object} state
 * @param {number} cardIndex
 * @param {number} rowIndex
 * @param {'weight' | 'reps'} field
 * @param {number} delta
 */
export function nudgeRow(state, cardIndex, rowIndex, field, delta) {
  const card = state.live.cards[cardIndex];
  const row = card.rows[rowIndex];

  if (field === 'weight') {
    if (row.weight === null) {
      return state;
    }
    const { step, min } = LIFTS[row.exerciseId];
    // Floor at the lightest the equipment loads to, not at one step.
    const next = Math.max(min, row.weight + step * delta);
    return updateLiveCard(state, cardIndex, (c) => ({
      ...c,
      rows: c.rows.map((r, ri) => (ri === rowIndex ? { ...r, weight: next } : r)),
    }));
  }

  if (field === 'reps') {
    const next = Math.max(1, row.reps + delta);
    return updateLiveCard(state, cardIndex, (c) => ({
      ...c,
      rows: c.rows.map((r, ri) => (ri === rowIndex ? { ...r, reps: next } : r)),
    }));
  }

  return state;
}

/**
 * Marks a card skipped, stamping `skippedAt`. Any rows already checked on
 * it stay checked -- those sets happened, and `finishSession` logs them
 * alongside the skip entry. Touches the live session.
 */
export function skipCard(state, cardIndex, now) {
  const next = updateLiveCard(state, cardIndex, (card) => ({
    ...card,
    skipped: true,
    skippedAt: now,
  }));
  return { ...next, live: { ...next.live, lastTouchedAt: now } };
}

/**
 * Whether a card is fully resolved: skipped, or (for cardio) finished, or
 * (lift/superset/core) every row checked.
 */
export function cardDone(card) {
  if (card.skipped) {
    return true;
  }
  if (card.type === 'cardio') {
    return card.cardioDone === true;
  }
  return card.rows.every((r) => r.checked);
}

function findCardioIndex(cards) {
  return cards.findIndex((c) => c.type === 'cardio');
}

/**
 * Sets the cardio card's machine. A no-op (returns `state` unchanged) if
 * `machine` isn't one of `CARDIO.machines`.
 *
 * @param {object} state
 * @param {number} cardIndex
 * @param {string} machine
 */
export function setCardioMachine(state, cardIndex, machine) {
  if (!CARDIO.machines.includes(machine)) {
    return state;
  }
  return updateLiveCard(state, cardIndex, (card) => ({ ...card, machine }));
}

/**
 * Starts (or resumes) the cardio timer on the session's cardio card.
 */
export function startCardio(state, now) {
  const idx = findCardioIndex(state.live.cards);
  const next = updateLiveCard(state, idx, (card) => ({ ...card, cardioStartedAt: now }));
  return { ...next, live: { ...next.live, lastTouchedAt: now } };
}

/**
 * Pauses the cardio timer, folding elapsed time into `cardioElapsedMs`.
 */
export function pauseCardio(state, now) {
  const idx = findCardioIndex(state.live.cards);
  const card = state.live.cards[idx];
  if (card.cardioStartedAt === null) {
    return state;
  }
  const elapsed = now - card.cardioStartedAt;
  const next = updateLiveCard(state, idx, (c) => ({
    ...c,
    cardioStartedAt: null,
    cardioElapsedMs: c.cardioElapsedMs + elapsed,
  }));
  return { ...next, live: { ...next.live, lastTouchedAt: now } };
}

/**
 * Stops the cardio timer (folding any running elapsed time) and marks the
 * cardio card done.
 */
export function finishCardio(state, now) {
  const idx = findCardioIndex(state.live.cards);
  const card = state.live.cards[idx];
  const elapsed = card.cardioStartedAt !== null ? now - card.cardioStartedAt : 0;
  const next = updateLiveCard(state, idx, (c) => ({
    ...c,
    cardioStartedAt: null,
    cardioElapsedMs: c.cardioElapsedMs + elapsed,
    cardioDone: true,
  }));
  return { ...next, live: { ...next.live, lastTouchedAt: now } };
}

/**
 * Moves to the next card, capped at `cards.length` (meaning "past the
 * last card").
 */
export function advance(state) {
  const { cardIndex, cards } = state.live;
  const next = Math.min(cardIndex + 1, cards.length);
  return { ...state, live: { ...state.live, cardIndex: next } };
}

/**
 * Updates `lastTouchedAt` on the live session without otherwise changing
 * anything. No-op if there is no live session.
 */
export function touch(state, now) {
  if (!state.live) {
    return state;
  }
  return { ...state, live: { ...state.live, lastTouchedAt: now } };
}

// Checked rows are logged whether or not the card was later skipped (the
// sets happened); a skipped card additionally logs one skip entry per
// exercise, dated when the skip was tapped. `endedAt` is only a fallback
// for a card skipped before `skippedAt` existed.
function flattenSets(live, endedAt) {
  const sets = [];
  for (const card of live.cards) {
    for (const row of card.rows) {
      if (row.checked) {
        sets.push({
          sessionId: live.id,
          exerciseId: row.exerciseId,
          setIndex: row.setIndex,
          prescribedWeight: row.prescribedWeight,
          prescribedReps: row.prescribedReps,
          weight: row.weight,
          reps: row.reps,
          at: row.checkedAt,
        });
      }
    }
    if (card.skipped) {
      const at = card.skippedAt === null || card.skippedAt === undefined ? endedAt : card.skippedAt;
      for (const exerciseId of card.exerciseIds) {
        sets.push({ sessionId: live.id, exerciseId, skipped: true, at });
      }
    }
  }
  return sets;
}

/**
 * The stored form of a card: structure only. The live card's `rows` are
 * what `sets` is built from, so keeping them on the session record
 * duplicated every logged set (a finished session was ~10 KB, over half of
 * it rows). What History and progression still need from a card is which
 * exercises it held, in what order, and whether it was skipped.
 *
 * @param {object} card - a live card
 * @returns {{ type: string, exerciseIds: string[], skipped: boolean, skippedAt: number|null }}
 */
export function slimCard(card) {
  return {
    type: card.type,
    exerciseIds: Array.isArray(card.exerciseIds) ? [...card.exerciseIds] : [],
    skipped: Boolean(card.skipped),
    skippedAt: card.skippedAt === undefined ? null : card.skippedAt,
  };
}

/**
 * Closes out the live session: flattens checked rows (plus one skip entry
 * per skipped card's exercises) into `sets`, appends the session record to
 * `sessions` with slim cards, marks the slot's `doneSessionId` when every
 * non-skipped card is done, and clears `live`. Runs `ensureWeek` first so a
 * week rollover mid-session still marks the right (reset) week.
 *
 * @param {object} state
 * @param {number} now - ms timestamp
 * @param {number} [endedAt=now] - when the session actually ended, if that
 *   is not `now` (a stale session closes at its last-touched time, but the
 *   week still has to be keyed off the real `now`)
 */
export function finishSession(state, now, endedAt = now) {
  const ensured = ensureWeek(state, new Date(now));
  const live = ensured.live;
  const sets = flattenSets(live, endedAt);
  const status = live.cards.every(cardDone) ? 'done' : 'partial';
  const cardioCard = live.cards.find((c) => c.type === 'cardio');

  const session = {
    id: live.id,
    startedAt: live.startedAt,
    endedAt,
    pairingId: live.pairingId,
    slotIndex: live.slotIndex,
    programVersion: live.programVersion,
    status,
    cards: live.cards.map(slimCard),
    sets,
    cardio: {
      machine: cardioCard.machine,
      minutes: Math.round(cardioCard.cardioElapsedMs / 60000),
    },
  };

  let week = ensured.week;
  if (status === 'done') {
    week = {
      ...week,
      slots: week.slots.map((slot, i) =>
        i === live.slotIndex ? { ...slot, doneSessionId: live.id } : slot
      ),
    };
  }

  return {
    ...ensured,
    week,
    sessions: [...ensured.sessions, session],
    live: null,
    cardioMachine: cardioCard.machine,
  };
}

/**
 * Closes out the live session (`finishSession`) and immediately applies
 * progression from the resulting session record. Returns `state`
 * unchanged if there is no live session.
 *
 * @param {object} state
 * @param {number} now - ms timestamp
 */
export function completeSession(state, now) {
  if (!state.live) {
    return state;
  }
  const finished = finishSession(state, now);
  return applyProgression(finished, finished.sessions.at(-1));
}

/**
 * If the live session has gone stale (untouched for more than 6 hours),
 * closes it out at its last-touched time. Otherwise returns `state`
 * unchanged.
 *
 * The week is keyed off the real `now`, not the stale session's last touch:
 * passing `lastTouchedAt` as `now` made `ensureWeek` re-key the week back
 * to the session's (possibly previous) week, undoing the Monday reset on
 * the first boot of a new week.
 *
 * A stale session that still qualifies as `done` earns its progression
 * (same semantics as `completeSession`), but it never marks a slot in a
 * week it did not belong to -- after a rollover the new week starts clean.
 *
 * @param {object} state
 * @param {number} now - ms timestamp
 */
export function reconcileLive(state, now) {
  if (!state.live) {
    return state;
  }
  if (now - state.live.lastTouchedAt <= RECONCILE_MS) {
    return state;
  }

  const { lastTouchedAt, weekKey: staleWeekKey } = state.live;
  const ensured = ensureWeek(state, new Date(now));
  const rolledOver = ensured.week.key !== staleWeekKey;

  let next = finishSession(ensured, now, lastTouchedAt);
  const session = next.sessions.at(-1);

  if (rolledOver) {
    // The session belonged to the old week; restore this week's (reset)
    // slots so it cannot mark one of them done.
    next = { ...next, week: { ...next.week, slots: ensured.week.slots } };
  }

  if (session.status === 'done') {
    next = applyProgression(next, session);
  }

  return next;
}

/**
 * Recomputes `prescribedWeight`/`weight` for every unchecked row of the
 * given lift across the live session's lift/superset cards, using the
 * lift's current resolved max and adjust (e.g. right after a maxes-screen
 * `setMax`). Checked rows are left untouched -- they already happened at
 * the old weight. No-op (returns `state` unchanged) if there is no live
 * session.
 *
 * @param {object} state
 * @param {string} slug
 * @returns {object} new state
 */
export function recomputeRows(state, slug) {
  if (!state.live) {
    return state;
  }
  const lift = LIFTS[slug];
  const { max } = resolveMax(state, slug);
  const adjust = state.adjusts[slug] || 0;

  const cards = state.live.cards.map((card) => {
    if (card.type !== 'lift' && card.type !== 'superset') {
      return card;
    }
    if (!card.exerciseIds.includes(slug)) {
      return card;
    }
    const rows = card.rows.map((row) => {
      if (row.exerciseId !== slug || row.checked) {
        return row;
      }
      const weight = workingWeight({
        max,
        reps: row.prescribedReps,
        step: lift.step,
        adjust,
        min: lift.min,
      });
      return { ...row, prescribedWeight: weight, weight };
    });
    return { ...card, rows };
  });

  return { ...state, live: { ...state.live, cards } };
}

/**
 * The most recent logged sets for a lift, in setIndex order, from the most
 * recent session that contains it. `[]` if the lift has never been logged.
 */
export function lastSets(state, slug) {
  for (let i = state.sessions.length - 1; i >= 0; i--) {
    const matches = state.sessions[i].sets
      .filter((s) => s.exerciseId === slug && !s.skipped)
      .sort((a, b) => a.setIndex - b.setIndex);
    if (matches.length > 0) {
      return matches.map((s) => ({ weight: s.weight, reps: s.reps }));
    }
  }
  return [];
}

// ---------------------------------------------------------------------------
// Session summaries (Done screen)
// ---------------------------------------------------------------------------

// A session record keeps the pairingId it ran, and nothing repairs that
// later: an imported session (or one from a build with pairings this one
// does not have) must still render a History row.
function pairingLabelFor(pairingId) {
  const pairing = PAIRINGS.find((p) => p.id === pairingId);
  if (!pairing) {
    return 'Unknown workout';
  }
  return `${pairing.groups[0]} + ${pairing.groups[1]}`;
}

/**
 * Tallies checked rows (sets) and the pounds moved (weight x reps, over
 * checked rows that have a weight) across a set of LIVE cards. Stored
 * cards are slim and have no rows -- `summaryFromSession` tallies `sets`.
 */
function tallyCards(cards) {
  let sets = 0;
  let lbMoved = 0;
  for (const card of cards) {
    for (const row of card.rows) {
      if (!row.checked) continue;
      sets += 1;
      if (row.weight !== null && row.weight !== undefined) {
        lbMoved += row.weight * row.reps;
      }
    }
  }
  return { sets, lbMoved };
}

/**
 * Builds a Done-screen summary from a still-live session (the live object
 * itself has no `endedAt`, so duration runs through `now`).
 *
 * @param {object} live - state.live
 * @param {number} now - ms timestamp
 */
export function summaryFromLive(live, now) {
  const { sets, lbMoved } = tallyCards(live.cards);
  return {
    status: live.cards.every(cardDone) ? 'done' : 'partial',
    pairingLabel: pairingLabelFor(live.pairingId),
    sets,
    lbMoved,
    durationMs: now - live.startedAt,
  };
}

/**
 * Builds a Done-screen summary from a closed-out session record (has its
 * own `endedAt`). Tallies `sets` rather than card rows -- stored cards are
 * slim (see `slimCard`) -- and takes the status the session was closed
 * with rather than recomputing it.
 *
 * @param {object} session - an entry of state.sessions
 */
export function summaryFromSession(session) {
  let sets = 0;
  let lbMoved = 0;
  for (const set of session.sets || []) {
    if (set.skipped) continue;
    sets += 1;
    if (typeof set.weight === 'number') {
      lbMoved += set.weight * set.reps;
    }
  }
  return {
    status: session.status === 'partial' ? 'partial' : 'done',
    pairingLabel: pairingLabelFor(session.pairingId),
    sets,
    lbMoved,
    durationMs: session.endedAt - session.startedAt,
  };
}
