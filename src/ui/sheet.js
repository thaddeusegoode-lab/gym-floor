// Shared bottom-sheet component: a dark surface sliding up from the
// bottom with a backdrop. Used by Maxes (Task 12) and reused by Task 13.

import { h, raw, on } from './dom.js';

/**
 * Renders a bottom sheet: dimmed backdrop + sheet surface with a drag
 * handle, a title, and caller-supplied body markup.
 *
 * @param {object} opts
 * @param {string} opts.title
 * @param {string} opts.body - pre-built HTML, spliced in verbatim
 * @returns {string}
 */
export function renderSheet({ title, body }) {
  return h`<div class="backdrop" data-sheet-close></div><div class="sheet" role="dialog"><div class="handle"></div><h3>${title}</h3>${raw(body)}</div>`;
}

/**
 * Wires the backdrop tap-to-close. `onClose` is called with no arguments;
 * callers decide what "closed" means for their own state.
 *
 * @param {Element} root
 * @param {object} opts
 * @param {() => void} opts.onClose
 */
export function bindSheet(root, { onClose }) {
  on(root, '[data-sheet-close]', 'click', () => {
    onClose();
  });
}
