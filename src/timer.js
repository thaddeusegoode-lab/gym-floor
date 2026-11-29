/**
 * Calculate remaining time in milliseconds.
 *
 * Returns Math.max(0, endsAt - now). If endsAt is null or undefined, returns 0.
 *
 * @param {number|null|undefined} endsAt - end timestamp in milliseconds
 * @param {number} now - current timestamp in milliseconds
 * @returns {number} remaining milliseconds (>= 0)
 */
export function remaining(endsAt, now) {
  if (endsAt === null || endsAt === undefined) {
    return 0;
  }
  return Math.max(0, endsAt - now);
}

/**
 * Format milliseconds to 'm:ss' format, rounding UP to the nearest second.
 *
 * Examples:
 * - 0 ms → '0:00'
 * - 500 ms → '0:01' (rounds up)
 * - 5000 ms → '0:05'
 * - 89500 ms → '1:30' (89.5 rounds up to 90)
 * - 90000 ms → '1:30'
 *
 * Use this for a *clock*: something counting down that you watch. A
 * session length is not a stopwatch reading -- `formatDuration` below owns
 * that, because `68:12` is both wrong-looking and ambiguous next to `1:30`.
 *
 * @param {number} ms - milliseconds
 * @returns {string} formatted time as 'm:ss'
 */
export function format(ms) {
  // Round UP to the nearest second: Math.ceil(ms / 1000)
  const totalSeconds = Math.ceil(ms / 1000);

  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Format a *duration* -- how long a session took -- to the nearest minute,
 * with its unit.
 *
 * `format` had no hour rollover, so a 68-minute session rendered as
 * `68:12` in the Done tile and in every History row; and with a rest bar
 * reading `1:30` on the same screen, the same glyph shape meant two
 * different scales.
 *
 * Examples:
 * - 0 ms -> '0 min'
 * - 32 min -> '32 min'
 * - 68 min 12 s -> '1 h 8 min'
 * - 120 min -> '2 h'
 *
 * @param {number} ms - milliseconds
 * @returns {string}
 */
export function formatDuration(ms) {
  const totalMinutes = Math.round(Math.max(0, ms) / 60000);
  if (totalMinutes < 60) {
    return `${totalMinutes} min`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes === 0 ? `${hours} h` : `${hours} h ${minutes} min`;
}
