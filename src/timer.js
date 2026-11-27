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
