// Done screen -- shown once a session's last card is passed (or when
// resuming right after one just finished, via ui.justFinishedId).

import { h, raw } from './dom.js';
import { formatDuration } from '../timer.js';
import { plural } from './text.js';

// A stat tile: the number first, at reading size, with its unit under it.
// Three `flex: 1` tiles gave ~103px each at 390px, so "1,250 lb moved" wrapped
// and the tiles stopped matching height (finding 30).
function tileHtml(value, unit) {
  return h`<div class="tile"><span class="tile-value">${value}</span><span class="tile-unit">${unit}</span></div>`;
}

/**
 * Renders the Done screen: headline (Done, or "Saved as partial" for a
 * partial session), the pairing worked, three stat tiles, and one 64px
 * primary button back to Home.
 *
 * @param {object} summary
 * @param {'done'|'partial'} summary.status
 * @param {string} summary.pairingLabel
 * @param {number} summary.sets
 * @param {number} summary.lbMoved
 * @param {number} [summary.skipped] - exercises passed over
 * @param {number} summary.durationMs
 * @param {string} [end] - markup in place of the button (a coached client's note)
 * @returns {string}
 */
export function renderDone({ status, pairingLabel, sets, lbMoved, skipped = 0, durationMs }, end = '') {
  const headline = status === 'partial' ? 'Saved as partial' : 'Done';
  const lbFormatted = lbMoved.toLocaleString('en-US');
  // F29: how much of the workout was passed over belongs on the screen
  // that reports the workout, next to the pairing it names.
  const skippedLine = skipped > 0 ? ` \u00b7 ${skipped} skipped` : '';

  return h`<div class="done-card">
    <h1 class="done-head">${headline}</h1>
    <div class="done-pairing">${pairingLabel}${skippedLine}</div>
    <div class="done-tiles">
      ${raw(tileHtml(String(sets), plural(sets, 'set')))}
      ${raw(tileHtml(lbFormatted, 'lb moved'))}
      ${raw(tileHtml(formatDuration(durationMs), 'total'))}
    </div>
    ${raw(end || '<button type="button" class="btn-primary" data-home>Back to home</button>')}
  </div>`;
}
