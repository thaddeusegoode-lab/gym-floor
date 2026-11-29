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
