import { LIFTS } from './program.js';
import { roundStep } from './percent.js';

/**
 * Estimates a max for a lift based on another lift's max (via a ratio).
 * For anchors, returns the resolved value directly.
 * For other lifts, returns ratio * resolved base, rounded to the lift's step.
 *
 * @param {string} slug - The lift slug
 * @param {function} resolve - Function that takes a slug and returns its max
 * @returns {number} The estimated max
 */
export function estimateFor(slug, resolve) {
  const lift = LIFTS[slug];
  if (lift.estimate.base === null) {
    // This is an anchor; return the resolved value
    return resolve(slug);
  }
  // Non-anchor: apply ratio to base
  const baseMax = resolve(lift.estimate.base);
  return roundStep(lift.estimate.ratio * baseMax, lift.step);
}

/**
 * Resolves a max for a lift from state, estimating if needed.
 * Falls back to 205 for bench-press anchors and 225 for squat anchors if missing.
 *
 * @param {object} state - The state object with maxes, adjusts, streaks
 * @param {string} slug - The lift slug
 * @returns {object} { max, source: 'you' | 'estimated' }
 */
export function resolveMax(state, slug) {
  if (state.maxes[slug]) {
    return {
      max: state.maxes[slug].max,
      source: state.maxes[slug].source,
    };
  }

  // Need to estimate. Use recursive resolution.
  const max = estimateFor(slug, (s) => {
    if (state.maxes[s]) {
      return state.maxes[s].max;
    }
    // Anchor is missing; fall back to defaults
    if (s === 'barbell-bench-press') {
      return 205;
    }
    if (s === 'barbell-back-squat') {
      return 225;
    }
    // Should not happen in practice
    throw new Error(`Missing max for anchor: ${s}`);
  });

  return {
    max,
    source: 'estimated',
  };
}

/**
 * Sets an explicit max for a lift, marking it as user-entered.
 * Clears any adjustment and resets the streak.
 * Returns a new state object (never mutates input).
 *
 * @param {object} state - Current state
 * @param {string} slug - The lift slug
 * @param {number} max - The new max
 * @returns {object} New state with the updated max
 */
export function setMax(state, slug, max) {
  return {
    ...state,
    maxes: {
      ...state.maxes,
      [slug]: {
        max,
        source: 'you',
        setAt: new Date().toISOString(),
      },
    },
    adjusts: (() => {
      const { [slug]: _, ...rest } = state.adjusts;
      return rest;
    })(),
    streaks: {
      ...state.streaks,
      [slug]: 0,
    },
  };
}

/**
 * Nudges a max by a number of steps (can be negative).
 * Floors the new max at one step, not at the lift's `min`: a max can
 * honestly be lighter than the empty bar, and flooring at the bar made `-`
 * raise a 25 lb max to 45. `workingWeight` handles targets under the `min`.
 * Marks the lift as user-entered.
 *
 * @param {object} state - Current state
 * @param {string} slug - The lift slug
 * @param {number} deltaSteps - Number of steps to adjust (positive or negative)
 * @returns {object} New state with the nudged max
 */
export function nudgeMax(state, slug, deltaSteps) {
  const lift = LIFTS[slug];
  const current = resolveMax(state, slug).max;
  const delta = deltaSteps * lift.step;
  const next = Math.max(lift.step, current + delta);
  return setMax(state, slug, next);
}
