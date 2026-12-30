// Shared display-string helpers. Program data stores equipment and machine
// names lowercase; only the display layer capitalises them, and it has to do
// it in one place -- `Chest · barbell` on a lift card one tap away from
// `Treadmill` on the cardio card was the same class of datum in two casings.

/**
 * Capitalises the first character, leaving the rest alone (so "barbell"
 * becomes "Barbell" and an already-capitalised "Bodyweight" is unchanged).
 *
 * @param {string} word
 * @returns {string}
 */
export function capitalize(word) {
  const text = String(word);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * The right form of a counted noun. "1 sets" is the kind of thing that
 * reads as a bug in a logbook.
 *
 * @param {number} count
 * @param {string} singular
 * @param {string} [many] - defaults to `${singular}s`
 * @returns {string}
 */
export function plural(count, singular, many = `${singular}s`) {
  return count === 1 ? singular : many;
}

// ---------------------------------------------------------------------------
// Targets lighter than the equipment. Keyed by program.js's `equipment`:
// what the lightest load is called, and what to use instead.
// ---------------------------------------------------------------------------
const LIGHTEST = {
  barbell: (min) => `the empty ${min} lb bar`,
  'smith machine': (min) => `the empty ${min} lb Smith bar`,
  'ez bar': (min) => `the empty ${min} lb EZ bar`,
  dumbbell: (min) => `the lightest ${min} lb dumbbells`,
  cable: (min) => `the lightest ${min} lb plate`,
  'selectorized machine': (min) => `the lightest ${min} lb plate`,
  'leg press': (min) => `the sled with ${min} lb on it`,
  'hack squat': (min) => `the sled with ${min} lb on it`,
};

const INSTEAD = {
  dumbbell: 'a resistance band or no weight',
  cable: 'a lighter dumbbell version',
};

/**
 * The load half of a preview line: `at 175 lb`, or for a target under the
 * equipment minimum `at about 15 lb, lighter than the empty 45 lb bar`.
 *
 * @param {{equipment: string, min: number}} lift
 * @param {{weight: number|null, suggested: number|null}} prescription
 * @returns {string}
 */
export function loadText(lift, { weight, suggested }) {
  if (weight !== null) {
    return `at ${weight} lb`;
  }
  const lighter = `lighter than ${LIGHTEST[lift.equipment](lift.min)}`;
  return suggested > 0 ? `at about ${suggested} lb, ${lighter}` : `at a weight ${lighter}`;
}

/**
 * What a lift card says in place of a prescribed weight when the target is
 * under the equipment minimum. Starts lowercase so a superset can put the
 * exercise's name in front of it.
 *
 * @param {{equipment: string, min: number}} lift
 * @param {number} suggested
 * @returns {string}
 */
export function pickWeightText(lift, suggested) {
  const about = suggested > 0 ? `about ${suggested} lb total, ` : '';
  const instead = INSTEAD[lift.equipment] || 'a lighter dumbbell or cable version';
  return `your target is ${about}lighter than ${LIGHTEST[lift.equipment](lift.min)}. Use ${instead}, or find a comfortable weight.`;
}
