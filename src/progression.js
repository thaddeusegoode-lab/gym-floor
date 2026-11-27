import { LIFTS } from './program.js';

/**
 * Evaluate a lift's performance based on rows and current streak.
 *
 * A row is "hit" when reps >= prescribedReps && weight >= prescribedWeight.
 * Only rows with checked === true are considered. A row with checked === false
 * counts as short. A row not hit is short.
 *
 * Returns:
 * - { deltaSteps: 1, streak: 0 } if shortCount === 0 (success)
 * - { deltaSteps: 0, streak: 1 } if shortCount === 1 (one miss) or shortCount >= 2 with streak === 0
 * - { deltaSteps: -1, streak: 0 } if shortCount >= 2 and streak >= 1 (failure with existing streak)
 * - { deltaSteps: 0, streak } if rows are empty (unchanged)
 *
 * @param {Array} rows - rows from a finished card
 * @param {number} [streak=0] - current streak
 * @returns {Object} { deltaSteps, streak }
 */
export function evaluateLift(rows, streak = 0) {
  if (!rows || rows.length === 0) {
    return { deltaSteps: 0, streak };
  }

  // Count rows not hit
  let shortCount = 0;
  for (const row of rows) {
    // Unchecked rows count as short
    if (row.checked === false) {
      shortCount++;
    } else if (row.reps < row.prescribedReps || row.weight < row.prescribedWeight) {
      // Checked but didn't meet targets
      shortCount++;
    }
  }

  if (shortCount === 0) {
    // All hit: success, reset streak
    return { deltaSteps: 1, streak: 0 };
  } else if (shortCount === 1) {
    // One miss: increment streak but no deltaSteps change
    return { deltaSteps: 0, streak: 1 };
  } else if (shortCount >= 2) {
    // Two or more misses
    if (streak >= 1) {
      // Had a streak: drop weight and reset streak
      return { deltaSteps: -1, streak: 0 };
    } else {
      // No prior streak: set streak to 1
      return { deltaSteps: 0, streak: 1 };
    }
  }
}

/**
 * Apply progression to state based on session results.
 *
 * For each card of type 'lift' or 'superset' that is not skipped:
 * - Group rows by exerciseId
 * - Call evaluateLift for each exercise's rows
 * - Update adjusts[slug] by deltaSteps × LIFTS[slug].step
 * - Update streaks[slug] with the new streak
 *
 * Core and cardio cards are ignored. Skipped cards leave adjusts and streaks untouched.
 *
 * @param {Object} state - { adjusts, streaks, ... }
 * @param {Object} session - { cards, ... } where each card is { type, exerciseIds, rows, skipped }
 * @returns {Object} new state with updated adjusts and streaks
 */
export function applyProgression(state, session) {
  const newAdjusts = { ...state.adjusts };
  const newStreaks = { ...state.streaks };

  for (const card of session.cards || []) {
    // Skip core and cardio cards
    if (card.type === 'core' || card.type === 'cardio') {
      continue;
    }

    // Skip skipped cards
    if (card.skipped) {
      continue;
    }

    // Process lift and superset cards
    if (card.type === 'lift' || card.type === 'superset') {
      // Group rows by exerciseId
      const rowsByExercise = {};
      for (const row of card.rows || []) {
        if (!rowsByExercise[row.exerciseId]) {
          rowsByExercise[row.exerciseId] = [];
        }
        rowsByExercise[row.exerciseId].push(row);
      }

      // Apply progression for each exercise
      for (const exerciseId in rowsByExercise) {
        const exerciseRows = rowsByExercise[exerciseId];
        const currentStreak = newStreaks[exerciseId] || 0;
        const result = evaluateLift(exerciseRows, currentStreak);

        // Update adjusts
        const lift = LIFTS[exerciseId];
        if (lift && result.deltaSteps !== 0) {
          newAdjusts[exerciseId] = (newAdjusts[exerciseId] || 0) + result.deltaSteps * lift.step;
        }

        // Update streaks
        newStreaks[exerciseId] = result.streak;
      }
    }
  }

  return {
    ...state,
    adjusts: newAdjusts,
    streaks: newStreaks,
  };
}
