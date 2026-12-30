export const PCT = {
  5: 0.85,
  8: 0.75,
  10: 0.70,
  12: 0.65,
  15: 0.60,
};

export function roundStep(lb, step) {
  return Math.round(lb / step) * step;
}

// The increment a weight is picked in when the equipment itself is too
// heavy to prescribe: whatever the lifter swaps in, 5 lb is the common step.
export const PICK_STEP = 5;

// The calculated target before any rounding to what the equipment loads.
function targetWeight({ max, reps, adjust = 0 }) {
  if (!(reps in PCT)) {
    throw new Error(`Unknown rep target: ${reps}`);
  }
  return max * PCT[reps] + adjust;
}

/**
 * The weight to prescribe, or null when the calculated target is below
 * `min`, the lightest the equipment loads to. It is never raised to `min`:
 * that put a 45 lb bar on a lifter whose whole estimated max was 25. The
 * unrounded target decides, so rounding cannot reach the minimum either.
 */
export function workingWeight({ max, reps, step, adjust = 0, min = step }) {
  if (targetWeight({ max, reps, adjust }) < min) {
    return null;
  }
  // Whole steps are added after rounding so an earned step always moves the
  // weight by exactly one step. A 5 lb remainder on a 10 lb stack (earned
  // under the minimum, see progression.js) has to be rounded with the rest.
  const part = adjust % step;
  return Math.max(roundStep(max * PCT[reps] + part, step) + (adjust - part), min);
}

/**
 * `workingWeight` plus what to offer when there is none: `suggested` is the
 * target rounded DOWN to 5 lb (0 when it is lighter than that), and null
 * whenever a weight is prescribed.
 *
 * @returns {{ weight: number|null, suggested: number|null }}
 */
export function prescribe(args) {
  const weight = workingWeight(args);
  if (weight !== null) {
    return { weight, suggested: null };
  }
  const suggested = Math.max(0, Math.floor(targetWeight(args) / PICK_STEP) * PICK_STEP);
  return { weight, suggested };
}

export function epley(weight, reps, step) {
  if (reps === 1) {
    return roundStep(weight, step);
  }
  return Math.round(weight * (1 + reps / 30) / step) * step;
}
