import { PAIRINGS, LIFTS, CORE_POOL, CARDIO, PROGRAM_VERSION } from './program.js';
import { prescribe, PICK_STEP } from './percent.js';
import { resolveMax } from './maxes.js';
import { ensureWeek, weekKey } from './week.js';
import { applyProgression } from './progression.js';

const REST_MS = 90000;
const RECONCILE_MS = 6 * 60 * 60 * 1000;

// ---------------------------------------------------------------------------
// Row / card builders
// ---------------------------------------------------------------------------

function makeRow({ exerciseId, setIndex, label, prescribedWeight, aim, prescribedReps, unit }) {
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
  if (aim !== undefined) {
    row.aim = aim;
  }
  return row;
}

// The weight fields of a lift row. When the target is lighter than the
// equipment loads to, `prescribedWeight` is null and the row carries an
// `aim` (the suggested weight) instead -- only such rows have that key (see `picksWeight`).
function liftWeight(state, exerciseId, reps) {
  const lift = LIFTS[exerciseId];
  const { max } = resolveMax(state, exerciseId);
  const { weight, suggested } = prescribe({
    max,
    reps,
    step: lift.step,
    adjust: state.adjusts[exerciseId] || 0,
    min: lift.min,
  });
  return weight === null
    ? { prescribedWeight: null, aim: suggested }
    : { prescribedWeight: weight };
}

/**
 * Whether the lifter picks this row's weight himself, because its target is
 * below the lightest the equipment loads to. Core rows have no weight either
 * but are not this: they never carry an `aim`.
 *
 * @param {object} row
 * @returns {boolean}
 */
export function picksWeight(row) {
  return typeof row.aim === 'number';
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
        ...weight,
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
        ...weightA,
        prescribedReps: liftA.reps,
      })
    );
    rows.push(
      makeRow({
        exerciseId: liftB.exerciseId,
        setIndex: i,
        label: `${i + 1}B`,
        ...weightB,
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
 * The session the session screen currently has open, or null. Every
 * function below reads the live session through this rather than off a
 * single `state.live`: since 1.2.0 any number of workouts can be in
 * progress at once (`state.lives`, keyed by slotIndex) and `activeSlot`
 * names the one on screen.
 *
 * @param {object} state
 * @returns {object|null}
 */
export function activeLive(state) {
  const lives = state.lives || {};
  return lives[state.activeSlot] ?? null;
}

/**
 * Writes `live` back under `state.activeSlot`, immutably. Never touches
 * another slot's session.
 */
function putLive(state, live) {
  return { ...state, lives: { ...state.lives, [state.activeSlot]: live } };
}

/**
 * Opens the given slot's session: resumes the one already in progress
 * there, or builds a new one. Never blocked by another workout being in
 * progress -- that lock was 1.1.0's, and it stopped Henry walking to a
 * free rack mid-session.
 *
 * @param {object} state
 * @param {number} slotIndex
 * @param {number} now - ms timestamp
 * @returns {object} new state
 */
export function startSession(state, slotIndex, now) {
  const ensured = ensureWeek(state, new Date(now));

  // Resume: the stored session keeps its own cardIndex, cards and
  // weekKey. Only which slot is on screen changes.
  if ((ensured.lives || {})[slotIndex]) {
    return { ...ensured, activeSlot: slotIndex };
  }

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
  return { ...ensured, lives: { ...ensured.lives, [slotIndex]: live }, activeSlot: slotIndex };
}

/**
 * Closes the session screen without closing the session: the workout
 * stays in `lives` (Home shows it as `Resume`), nothing is logged. This is
 * what the top bar's `‹ Week` does.
 *
 * @param {object} state
 * @returns {object} new state
 */
export function leaveSession(state) {
  return { ...state, activeSlot: null };
}

/**
 * Moves the open session to any card, clamped to `0..cards.length`
 * (`cards.length` meaning "past the last card", i.e. the Done screen).
 * Always allowed: a card already done or skipped is still reachable, which
 * is the whole point of the exercise strip. Touches the session.
 *
 * @param {object} state
 * @param {number} cardIndex
 * @param {number} now - ms timestamp
 * @returns {object} new state
 */
export function jumpTo(state, cardIndex, now) {
  const live = activeLive(state);
  if (!live) {
    return state;
  }
  const next = Math.max(0, Math.min(cardIndex, live.cards.length));
  return putLive(state, { ...live, cardIndex: next, lastTouchedAt: now });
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
  const live = activeLive(state);
  const cards = live.cards.map((card, ci) => (ci === cardIndex ? updater(card) : card));
  return putLive(state, { ...live, cards });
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
  return putLive(next, { ...activeLive(next), lastTouchedAt: now });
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
 * weight is null (core/cardio rows have none) is a no-op, unless the row
 * is one the lifter picks a weight for (`picksWeight`): there the first tap
 * fills in the suggestion, and later ones move by 5 lb down to 5, since he
 * is not on the equipment that sets the lift's own step and min. The pick
 * carries to the later unchecked sets that still held the same value.
 *
 * @param {object} state
 * @param {number} cardIndex
 * @param {number} rowIndex
 * @param {'weight' | 'reps'} field
 * @param {number} delta
 */
export function nudgeRow(state, cardIndex, rowIndex, field, delta) {
  const card = activeLive(state).cards[cardIndex];
  const row = card.rows[rowIndex];

  if (field === 'weight' && picksWeight(row)) {
    const next = Math.max(
      PICK_STEP,
      row.weight === null ? row.aim : row.weight + PICK_STEP * delta
    );
    return updateLiveCard(state, cardIndex, (c) => ({
      ...c,
      rows: c.rows.map((r, ri) => {
        const follows =
          ri > rowIndex &&
          !r.checked &&
          picksWeight(r) &&
          r.exerciseId === row.exerciseId &&
          r.weight === row.weight;
        return ri === rowIndex || follows ? { ...r, weight: next } : r;
      }),
    }));
  }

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
  return putLive(next, { ...activeLive(next), lastTouchedAt: now });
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
  const idx = findCardioIndex(activeLive(state).cards);
  const next = updateLiveCard(state, idx, (card) => ({ ...card, cardioStartedAt: now }));
  return putLive(next, { ...activeLive(next), lastTouchedAt: now });
}

/**
 * Pauses the cardio timer, folding elapsed time into `cardioElapsedMs`.
 */
export function pauseCardio(state, now) {
  const live = activeLive(state);
  const idx = findCardioIndex(live.cards);
  const card = live.cards[idx];
  if (card.cardioStartedAt === null) {
    return state;
  }
  const elapsed = now - card.cardioStartedAt;
  const next = updateLiveCard(state, idx, (c) => ({
    ...c,
    cardioStartedAt: null,
    cardioElapsedMs: c.cardioElapsedMs + elapsed,
  }));
  return putLive(next, { ...activeLive(next), lastTouchedAt: now });
}

/**
 * Stops the cardio timer (folding any running elapsed time) and marks the
 * cardio card done.
 */
export function finishCardio(state, now) {
  const live = activeLive(state);
  const idx = findCardioIndex(live.cards);
  const card = live.cards[idx];
  const elapsed = card.cardioStartedAt !== null ? now - card.cardioStartedAt : 0;
  const next = updateLiveCard(state, idx, (c) => ({
    ...c,
    cardioStartedAt: null,
    cardioElapsedMs: c.cardioElapsedMs + elapsed,
    cardioDone: true,
  }));
  return putLive(next, { ...activeLive(next), lastTouchedAt: now });
}

/**
 * Moves to the next card, capped at `cards.length` (meaning "past the
 * last card").
 */
export function advance(state) {
  const live = activeLive(state);
  const next = Math.min(live.cardIndex + 1, live.cards.length);
  return putLive(state, { ...live, cardIndex: next });
}

/**
 * Updates `lastTouchedAt` on the live session without otherwise changing
 * anything. No-op if there is no live session.
 */
export function touch(state, now) {
  const live = activeLive(state);
  if (!live) {
    return state;
  }
  return putLive(state, { ...live, lastTouchedAt: now });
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
          ...(picksWeight(row) ? { aim: row.aim } : {}),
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
 * Closes out the open session: flattens checked rows (plus one skip entry
 * per skipped card's exercises) into `sets`, appends the session record to
 * `sessions` with slim cards, marks the slot's `doneSessionId` when every
 * non-skipped card is done, and removes it from `lives` (leaving any other
 * workout in progress exactly where it was). Runs `ensureWeek` first so a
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
  const live = activeLive(ensured);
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

  const lives = { ...ensured.lives };
  delete lives[ensured.activeSlot];

  return {
    ...ensured,
    week,
    sessions: [...ensured.sessions, session],
    lives,
    activeSlot: null,
    cardioMachine: cardioCard.machine,
  };
}

/**
 * Closes out the open session (`finishSession`) and immediately applies
 * progression from the resulting session record. Returns `state`
 * unchanged if no session is open.
 *
 * @param {object} state
 * @param {number} now - ms timestamp
 */
export function completeSession(state, now) {
  if (!activeLive(state)) {
    return state;
  }
  const finished = finishSession(state, now);
  return applyProgression(finished, finished.sessions.at(-1));
}

/**
 * Closes out the session open at `state.activeSlot`, at its last-touched
 * time rather than `now`. Used by `reconcileLive` for each stale session.
 *
 * The week is keyed off the real `now`, not the stale session's last touch:
 * passing `lastTouchedAt` as `now` made `ensureWeek` re-key the week back
 * to the session's (possibly previous) week, undoing the Monday reset on
 * the first boot of a new week.
 *
 * A stale session that still qualifies as `done` earns its progression
 * (same semantics as `completeSession`), but it never marks a slot in a
 * week it did not belong to -- after a rollover the new week starts clean.
 */
function closeStale(state, now) {
  const { lastTouchedAt, weekKey: staleWeekKey } = activeLive(state);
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
 * Closes out every session that has gone stale (untouched for more than 6
 * hours), each at its own last-touched time. Returns `state` unchanged
 * (same reference) when none has. Several workouts can be in progress at
 * once, so this walks all of `lives`, not one session: the Tuesday workout
 * abandoned at the water fountain closes without disturbing the one Henry
 * is standing in.
 *
 * `activeSlot` survives only if its own session did.
 *
 * @param {object} state
 * @param {number} now - ms timestamp
 */
export function reconcileLive(state, now) {
  const slotKeys = Object.keys(state.lives || {});
  if (slotKeys.length === 0) {
    return state;
  }

  let next = state;
  let closedAny = false;

  for (const key of slotKeys) {
    const live = next.lives[key];
    if (!live || now - live.lastTouchedAt <= RECONCILE_MS) {
      continue;
    }
    // closeStale (via finishSession) works on whichever slot is open, so
    // each stale one is opened for the length of its own close.
    next = closeStale({ ...next, activeSlot: Number(key) }, now);
    closedAny = true;
  }

  if (!closedAny) {
    return state;
  }

  const stillOpen =
    state.activeSlot !== null &&
    state.activeSlot !== undefined &&
    Object.prototype.hasOwnProperty.call(next.lives, String(state.activeSlot));

  return { ...next, activeSlot: stillOpen ? state.activeSlot : null };
}

/**
 * Recomputes `prescribedWeight`/`weight` for every unchecked row of the
 * given lift across the OPEN session's lift/superset cards, using the
 * lift's current resolved max and adjust (e.g. right after a maxes-screen
 * `setMax`). Checked rows are left untouched -- they already happened at
 * the old weight. No-op (returns `state` unchanged) if no session is open.
 *
 * A session in progress on another slot keeps the weights it was built
 * with: repricing a workout Henry is not standing in would change numbers
 * he is not looking at, and he will see the new max when he resumes a card
 * he has not started.
 *
 * @param {object} state
 * @param {string} slug
 * @returns {object} new state
 */
export function recomputeRows(state, slug) {
  const live = activeLive(state);
  if (!live) {
    return state;
  }

  const cards = live.cards.map((card) => {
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
      const { aim: _old, ...rest } = row;
      const weight = liftWeight(state, slug, row.prescribedReps);
      return { ...rest, ...weight, weight: weight.prescribedWeight };
    });
    return { ...card, rows };
  });

  return putLive(state, { ...live, cards });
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
 * The status of the most recent session logged against `slotIndex` in the
 * week `state.week.key` names: `'done'`, `'partial'`, or null when nothing
 * was logged there this week.
 *
 * F4: a session saved as partial clears `lives` and deliberately never
 * sets the slot's `doneSessionId`, so Home had nothing left to read and
 * said the slot was untouched -- `Open workout 3`, counter unchanged,
 * tapping it starting over. `done`/`live` were the only two slot states;
 * this is the third, derived rather than stored (the session records are
 * already the truth, and `ensureWeek`'s Monday reset drops last week's
 * partials on its own because they are keyed by week).
 *
 * @param {object} state
 * @param {number} slotIndex
 * @returns {'done'|'partial'|null}
 */
export function lastStatusForSlot(state, slotIndex) {
  const key = state.week && state.week.key;
  let status = null;
  for (const session of state.sessions || []) {
    if (session.slotIndex !== slotIndex) {
      continue;
    }
    const at = session.endedAt === undefined ? session.startedAt : session.endedAt;
    if (key && weekKey(new Date(at)) !== key) {
      continue;
    }
    // `sessions` is append-only, so the last match is the latest.
    status = session.status === 'partial' ? 'partial' : 'done';
  }
  return status;
}

/**
 * Builds a Done-screen summary from a still-live session (the live object
 * itself has no `endedAt`, so duration runs through `now`).
 *
 * @param {object} live - the open live session (`activeLive(state)`)
 * @param {number} now - ms timestamp
 */
export function summaryFromLive(live, now) {
  const { sets, lbMoved } = tallyCards(live.cards);
  return {
    status: live.cards.every(cardDone) ? 'done' : 'partial',
    pairingLabel: pairingLabelFor(live.pairingId),
    sets,
    lbMoved,
    // F29: the Done screen never said how many exercises were passed over.
    skipped: live.cards.filter((card) => card.skipped).length,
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
    skipped: (session.cards || []).filter((card) => card.skipped).length,
    durationMs: session.endedAt - session.startedAt,
  };
}
