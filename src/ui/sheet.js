// Shared bottom-sheet component: a dark surface sliding up from the
// bottom with a backdrop. Used by Maxes (Task 12) and reused by Task 13.

import { h, raw, on } from './dom.js';

/**
 * Renders a bottom sheet: dimmed backdrop + sheet surface with a drag
 * handle, a title, and caller-supplied body markup. Both the backdrop and
 * sheet render with an extra `enter` class, which puts them at their
 * closed position/opacity; `bindSheet` removes it on the next animation
 * frame so the CSS transition actually plays (a slide-up/fade-in instead
 * of appearing already open).
 *
 * @param {object} opts
 * @param {string} opts.title
 * @param {string} opts.body - pre-built HTML, spliced in verbatim
 * @returns {string}
 */
export function renderSheet({ title, body }) {
  return h`<div class="backdrop enter" data-sheet-close></div><div class="sheet enter" role="dialog"><div class="handle"></div><h3>${title}</h3>${raw(body)}</div>`;
}

/**
 * Wires the backdrop tap-to-close, and un-does the sheet/backdrop's
 * initial `enter` class on the next animation frame so the slide-up/
 * fade-in transition plays. `onClose` is called with no arguments;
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

  const sheetEl = root.querySelector ? root.querySelector('.sheet') : null;
  const backdropEl = root.querySelector ? root.querySelector('.backdrop') : null;
  if (sheetEl || backdropEl) {
    const schedule = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (fn) => fn();
    schedule(() => {
      if (sheetEl && sheetEl.classList) sheetEl.classList.remove('enter');
      if (backdropEl && backdropEl.classList) backdropEl.classList.remove('enter');
    });
  }
}
