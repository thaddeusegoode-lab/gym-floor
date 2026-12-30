// Pure logic for the "Starting weights" screen: three strength-standard
// presets plus the two writes that leave setup -- apply three numbers to
// the anchors, or skip. Both only ever touch `barbell-bench-press` and
// `barbell-back-squat` -- every other lift's max re-derives on read (see
// maxes.js's estimateFor), so setting the two anchors is enough to seed
// every prescribed weight in the program.

import { LIFTS, PAIRINGS } from './program.js';
import { orderedWeek } from './week.js';
import { roundStep, prescribe } from './percent.js';
import { setMax } from './maxes.js';

const BENCH = 'barbell-bench-press';
const SQUAT = 'barbell-back-squat';

// Rough strength-standard bands for a male lifter: one-rep max as a
// multiple of body weight. Gym-floor rules of thumb, not lab data -- same
// spirit as program.js's lift-to-lift ratios -- rounded to the nearest 5 lb
// by `templateMaxes`.
export const TEMPLATES = {
  beginner: { bench: 0.6, squat: 0.8 },
  intermediate: { bench: 0.95, squat: 1.2 },
  advanced: { bench: 1.3, squat: 1.7 },
};

/**
 * A preset's bench/squat one-rep max for a given body weight, rounded to
 * the nearest 5 lb.
 *
 * @param {number} bodyWeight
 * @param {'beginner'|'intermediate'|'advanced'} level
 * @returns {{bench: number, squat: number}}
 */
export function templateMaxes(bodyWeight, level) {
  const t = TEMPLATES[level];
  return {
    bench: roundStep(bodyWeight * t.bench, 5),
    squat: roundStep(bodyWeight * t.squat, 5),
  };
}

/**
 * { sets, reps } for a slug from the first pairing in the current week
 * that contains it, falling back to the first pairing in the whole
 * program -- the same lookup `src/ui/maxes.js`'s max-sheet preview uses,
 * duplicated here (rather than imported) so this pure module never reaches
 * into the UI layer.
 */
function prescriptionFor(state, slug) {
  const rows = orderedWeek(state.week.slots);
  for (const row of rows) {
    const lift = row.pairing.lifts.find((l) => l.exerciseId === slug);
    if (lift) return { sets: lift.sets, reps: lift.reps };
  }
  for (const pairing of PAIRINGS) {
    const lift = pairing.lifts.find((l) => l.exerciseId === slug);
    if (lift) return { sets: lift.sets, reps: lift.reps };
  }
  return { sets: 0, reps: 5 };
}

/**
 * Applies three numbers to the anchors: sets both maxes (source `'you'`,
 * clearing any adjust/streak -- see `setMax`), stores body weight, and
 * marks setup done. Never mutates `state`.
 *
 * @param {object} state
 * @param {{bodyWeight: number, bench: number, squat: number}} values
 * @returns {object} new state
 */
export function applyStartingWeights(state, { bodyWeight, bench, squat }) {
  let next = setMax(state, BENCH, bench);
  next = setMax(next, SQUAT, squat);
  return { ...next, bodyWeight, setupDone: true };
}

/**
 * Marks setup done without touching any max or body weight.
 *
 * @param {object} state
 * @returns {object} new state
 */
export function skipSetup(state) {
  return { ...state, setupDone: true };
}

/**
 * Re-seeds the setup draft when returning from the max sheet, updating only
 * the saved lift's value and clearing the level if it differs from the
 * template. Used by maxes.js's Save handler when returnTo === 'setup'.
 *
 * @param {object} state
 * @param {string} slug - the lift that was saved ('barbell-bench-press' or 'barbell-back-squat')
 * @returns {object} new state
 */
export function reseedSetupForSave(state, slug) {
  const ui = (state.ui && state.ui.setup) || {
    bodyWeight: state.bodyWeight,
    bench: state.maxes['barbell-bench-press']?.max || 205,
    squat: state.maxes['barbell-back-squat']?.max || 225,
    level: null,
  };

  const isBench = slug === BENCH;
  const isSquat = slug === SQUAT;
  if (!isBench && !isSquat) {
    return state; // Not a setup anchor lift, return unchanged
  }

  // Get the new value from the state's saved maxes
  const newValue = state.maxes[slug]?.max;
  if (newValue === undefined) {
    return state;
  }

  const patch = { [isBench ? 'bench' : 'squat']: newValue };

  // Clear level if the new value differs from the template
  if (ui.level) {
    const template = templateMaxes(ui.bodyWeight, ui.level);
    const templateValue = isBench ? template.bench : template.squat;
    if (newValue !== templateValue) {
      patch.level = null;
    }
  }

  return {
    ...state,
    ui: {
      ...(state.ui || {}),
      setup: { ...ui, ...patch },
    },
  };
}

/**
 * Applies a stepper delta to a setup field. When the field is bodyWeight
 * and a level is selected, recomputes bench and squat via templateMaxes
 * and keeps the level selected. When bench or squat are edited directly,
 * clears the level (a manual override).
 *
 * @param {object} state - the current state
 * @param {string} field - 'bodyWeight', 'bench', or 'squat'
 * @param {number} delta - the change in value (already multiplied by STEP)
 * @returns {object} new state
 */
export function setupAction(state, field, delta) {
  const STEP = 5;
  const FLOORS = { bodyWeight: 80, bench: 45, squat: 45 };

  const ui = (state.ui && state.ui.setup) || {
    bodyWeight: state.bodyWeight,
    bench: ((state.maxes && state.maxes['barbell-bench-press']?.max) || 205),
    squat: ((state.maxes && state.maxes['barbell-back-squat']?.max) || 225),
    level: null,
  };

  const floor = FLOORS[field];
  const next = Math.max(floor, ui[field] + delta);
  const patch = { [field]: next };

  // If body weight changed and a level is selected, recompute bench/squat
  if (field === 'bodyWeight' && ui.level) {
    const { bench, squat } = templateMaxes(next, ui.level);
    patch.bench = bench;
    patch.squat = squat;
  } else if (field === 'bench' || field === 'squat') {
    // Editing bench or squat by hand is a deliberate override
    patch.level = null;
  }

  return {
    ...state,
    ui: {
      ...(state.ui || {}),
      setup: { ...ui, ...patch },
    },
  };
}

/**
 * The preview the setup screen shows for a candidate bench/squat: each
 * anchor's today-prescribed set, and how many other lifts in the program
 * will still be estimated off these two once applied (every `LIFTS` entry
 * except the two anchors and anything already set by Henry). A set whose
 * target is under the bar has `weight: null` and a `suggested` weight.
 *
 * @param {object} state
 * @param {{bench: number, squat: number}} candidates
 * @returns {{
 *   benchSet: {sets: number, reps: number, weight: number|null, suggested: number|null},
 *   squatSet: {sets: number, reps: number, weight: number|null, suggested: number|null},
 *   derivedCount: number
 * }}
 */
export function previewFor(state, { bench, squat }) {
  const benchLift = LIFTS[BENCH];
  const squatLift = LIFTS[SQUAT];
  const benchP = prescriptionFor(state, BENCH);
  const squatP = prescriptionFor(state, SQUAT);

  const benchSet = {
    sets: benchP.sets,
    reps: benchP.reps,
    ...prescribe({ max: bench, reps: benchP.reps, step: benchLift.step, adjust: 0, min: benchLift.min }),
  };
  const squatSet = {
    sets: squatP.sets,
    reps: squatP.reps,
    ...prescribe({ max: squat, reps: squatP.reps, step: squatLift.step, adjust: 0, min: squatLift.min }),
  };

  const derivedCount = Object.keys(LIFTS).filter((slug) => {
    if (slug === BENCH || slug === SQUAT) return false;
    const existing = state.maxes[slug];
    return !existing || existing.source !== 'you';
  }).length;

  return { benchSet, squatSet, derivedCount };
}
