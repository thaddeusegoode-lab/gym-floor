// Export/import: pure functions only (no DOM). `ui/history.js` wires these
// to the actual download/file-picker/clipboard calls.

import { migrate } from './schema.js';

/**
 * Serializes state for export: strips the transient `ui` key, 2-space
 * indented JSON.
 *
 * @param {object} state
 * @returns {string}
 */
export function serialize(state) {
  const { ui: _ui, ...rest } = state;
  return JSON.stringify(rest, null, 2);
}

/**
 * Parses an imported file's text back into a migrated state object.
 * Throws Error('not-json') if `text` isn't valid JSON, or whatever
 * `migrate` throws (e.g. Error('newer-version')) if the parsed object is a
 * newer schema version than this app understands.
 *
 * @param {string} text
 * @returns {object} migrated state
 */
export function parseImport(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('not-json');
  }
  return migrate(parsed);
}

/**
 * One point per session that logged at least one non-skip set for `slug`,
 * oldest first: `{ at, weight }` where `weight` is the max weight logged
 * for that lift in that session, and `at` is the session's `endedAt`.
 *
 * @param {object} state
 * @param {string} slug
 * @returns {{ at: number, weight: number }[]}
 */
export function maxTrend(state, slug) {
  const points = [];
  for (const session of state.sessions) {
    const weights = session.sets
      .filter((s) => s.exerciseId === slug && !s.skipped && typeof s.weight === 'number')
      .map((s) => s.weight);
    if (weights.length === 0) continue;
    points.push({ at: session.endedAt, weight: Math.max(...weights) });
  }
  return points;
}

/**
 * How to hand the export to the user, given what the browser can do.
 *
 * `a.download` is *defined* in iOS Safari, including a home-screen
 * (standalone) app -- but a standalone app has no download manager, so the
 * anchor click goes nowhere and Export looks broken. Share sheet first
 * (that is the one route that reaches Files/AirDrop/Mail on iOS), then a
 * copyable textarea, then the plain anchor download.
 *
 * @param {object} caps
 * @param {boolean} caps.canShareFiles - navigator.canShare({ files: [...] })
 * @param {boolean} caps.standalone - navigator.standalone === true
 * @param {boolean} caps.hasDownload - 'download' in a created <a>
 * @returns {'share' | 'textarea' | 'download'}
 */
export function exportStrategy({ canShareFiles, standalone, hasDownload }) {
  if (canShareFiles) {
    return 'share';
  }
  if (standalone || !hasDownload) {
    return 'textarea';
  }
  return 'download';
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

/**
 * Export filename for `now`, using its local date: 'gym-floor-YYYY-MM-DD.json'.
 *
 * @param {Date} now
 * @returns {string}
 */
export function exportFilename(now) {
  const y = now.getFullYear();
  const m = pad2(now.getMonth() + 1);
  const d = pad2(now.getDate());
  return `gym-floor-${y}-${m}-${d}.json`;
}
