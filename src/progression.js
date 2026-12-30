import { LIFTS, PAIRINGS } from './program.js';
import { PICK_STEP } from './percent.js';

// A set whose target was under the equipment minimum (see session.js's
// `picksWeight`; repeated here because session.js imports this module).
const hasAim = (row) => typeof row.aim === 'number';

/**
 * Evaluate a lift's performance in one session.
 *
 * A row is "hit" when `reps >= prescribedReps && weight >= prescribedWeight`.
 * Anything else is short, and so is every prescribed set that is missing
 * from `rows` -- a stored session's `sets` simply has no entry for a set
 * that was never checked, which is why `expectedSets` exists. (A live row
 * with `checked === false` also counts as short, for callers that pass live
 * rows.)
 *
 * Returns:
 * - `{ deltaSteps: 1, streak: 0 }` when nothing was short (full success)
 * - `{ deltaSteps: 0, streak: 0 }` when exactly one set was short -- the
 *   drop rule counts only sessions missing two or more, so one miss breaks
 *   the streak rather than building it
 * - `{ deltaSteps: 0, streak: 1 }` on the first session with two or more short
 * - `{ deltaSteps: -1, streak: 0 }` on a second consecutive 2+-short session
 * - `{ deltaSteps: 0, streak }` when nothing was expected or logged
 * - with any row that had no prescribed weight (its target was under the
 *   equipment minimum, so it carries an `aim`): `deltaSteps: 1`
 *   only when every expected set hit its reps at the suggestion or more,
 *   else 0. A blank or lighter pick is no evidence either way, so it never
 *   earns and never drops.
 *
 * @param {Array} rows - the lift's logged sets (or live rows)
 * @param {number} [streak=0] - consecutive 2+-short sessions so far
 * @param {number} [expectedSets] - sets the program prescribed; defaults to
 *   `rows.length` (nothing missing)
 * @returns {{ deltaSteps: number, streak: number }}
 */
export function evaluateLift(rows, streak = 0, expectedSets = undefined) {
  const logged = rows || [];
  const expected =
    expectedSets === undefined || expectedSets === null ? logged.length : expectedSets;

  if (logged.length === 0 && expected === 0) {
    return { deltaSteps: 0, streak };
  }

  if (logged.some(hasAim)) {
    const allHit =
      logged.length >= expected &&
      logged.every((row) => {
        const goal = row.prescribedWeight ?? row.aim;
        return (
          row.checked !== false &&
          row.reps >= row.prescribedReps &&
          typeof row.weight === 'number' &&
          row.weight >= goal
        );
      });
    return { deltaSteps: allHit ? 1 : 0, streak: 0 };
  }

  // Sets the program asked for that never got logged.
  let shortCount = Math.max(0, expected - logged.length);

  for (const row of logged) {
    if (row.checked === false) {
      shortCount++;
    } else if (row.reps < row.prescribedReps || row.weight < row.prescribedWeight) {
      shortCount++;
    }
  }

  if (shortCount === 0) {
    return { deltaSteps: 1, streak: 0 };
  }

  if (shortCount === 1) {
    // Spec: "If two consecutive sessions miss reps on two or more sets,
    // adjust drops." A session missing one set is not one of those, so it
    // breaks the streak instead of starting or continuing it.
    return { deltaSteps: 0, streak: 0 };
  }

  if (streak >= 1) {
    return { deltaSteps: -1, streak: 0 };
  }
  return { deltaSteps: 0, streak: 1 };
}

/**
 * How many sets the program prescribed for `exerciseId` on `card`, or null
 * when that cannot be known (an unknown pairingId, or a lift the pairing
 * does not list) -- in which case nothing counts as missing.
 *
 * Superset rows are interleaved A/B and capped at the shorter of the two
 * lifts, matching `buildSupersetCard`.
 */
function expectedSetsFor(session, card, exerciseId) {
  const pairing = PAIRINGS.find((p) => p.id === session.pairingId);
  if (!pairing) {
    return null;
  }

  if (card.type === 'superset') {
    const counts = card.exerciseIds
      .map((id) => pairing.lifts.find((l) => l.exerciseId === id))
      .filter(Boolean)
      .map((l) => l.sets);
    return counts.length === card.exerciseIds.length ? Math.min(...counts) : null;
  }

  const entry = pairing.lifts.find((l) => l.exerciseId === exerciseId);
  return entry ? entry.sets : null;
}

/**
 * Apply progression to state from a finished session record.
 *
 * For each stored card of type 'lift' or 'superset' that is not skipped,
 * each of its exercises is evaluated from the session's `sets` (stored
 * cards are slim and carry no rows) against the set count the program
 * prescribed, then `adjusts[slug]` moves by `deltaSteps x LIFTS[slug].step`
 * (5 lb steps for sets worked under the equipment minimum)
 * and `streaks[slug]` is updated.
 *
 * Core and cardio cards are ignored. Skipped cards leave adjusts and
 * streaks untouched, even when some of their sets were logged before the
 * skip.
 *
 * @param {Object} state - { adjusts, streaks, ... }
 * @param {Object} session - a `state.sessions` entry: { cards, sets, pairingId, ... }
 * @returns {Object} new state with updated adjusts and streaks
 */
export function applyProgression(state, session) {
  const newAdjusts = { ...state.adjusts };
  const newStreaks = { ...state.streaks };
  const allSets = session.sets || [];

  for (const card of session.cards || []) {
    if (card.type !== 'lift' && card.type !== 'superset') {
      continue;
    }
    if (card.skipped) {
      continue;
    }

    for (const exerciseId of card.exerciseIds) {
      const rows = allSets
        .filter((s) => s.exerciseId === exerciseId && !s.skipped)
        .sort((a, b) => a.setIndex - b.setIndex);

      const currentStreak = newStreaks[exerciseId] || 0;
      const result = evaluateLift(
        rows,
        currentStreak,
        expectedSetsFor(session, card, exerciseId)
      );

      const lift = LIFTS[exerciseId];
      if (lift && result.deltaSteps !== 0) {
        // Under the equipment minimum the weights move by 5 lb, whatever the
        // stack's own step: a 10 lb step would go from 5 lb straight to 20.
        const step = rows.some(hasAim) ? PICK_STEP : lift.step;
        newAdjusts[exerciseId] = (newAdjusts[exerciseId] || 0) + result.deltaSteps * step;
      }
      newStreaks[exerciseId] = result.streak;
    }
  }

  return {
    ...state,
    adjusts: newAdjusts,
    streaks: newStreaks,
  };
}
