// Done screen -- shown once a session's last card is passed (or when
// resuming right after one just finished, via ui.justFinishedId).

import { h } from './dom.js';
import { format } from '../timer.js';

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
 * @param {number} summary.durationMs
 * @returns {string}
 */
export function renderDone({ status, pairingLabel, sets, lbMoved, durationMs }) {
  const headline = status === 'partial' ? 'Saved as partial' : 'Done';
  const lbFormatted = lbMoved.toLocaleString('en-US');

  return h`<div class="done-card">
    <h2 class="done-head">${headline}</h2>
    <div class="done-pairing">${pairingLabel}</div>
    <div class="done-tiles">
      <div class="tile">${String(sets)} sets</div>
      <div class="tile">${lbFormatted} lb moved</div>
      <div class="tile">${format(durationMs)}</div>
    </div>
    <button type="button" class="btn-primary" data-home>Back to home</button>
  </div>`;
}
