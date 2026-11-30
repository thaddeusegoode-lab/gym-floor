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
  return h`<div class="backdrop enter" data-sheet-close></div><div class="sheet enter" role="dialog" aria-modal="true" aria-labelledby="sheet-title"><h2 id="sheet-title" tabindex="-1">${title}</h2><div class="handle"></div>${raw(body)}</div>`;
}

// ---------------------------------------------------------------------------
// Which sheet is on screen, by the id its caller gives it (a lift slug, a
// slot index). Module state, because the sheet it describes is a fact
// about the DOM rather than about `state`: the screen re-renders on every
// tap inside the sheet, and only `bindSheet` sees both the old and the new
// markup.
//
// F2: `renderSheet` always emits `class="sheet enter"`, so every `+`/`-`/
// mode tap used to restart the 250ms slide from translateY(100%) and yank
// focus back to the title -- measured: settled at top 313, tapped `+`,
// back at top 812. Sliding up and taking focus are what *opening* a sheet
// does; a re-render of one already open settles in the same task, before
// the browser paints the closed position, and leaves focus where the tap
// left it.
// ---------------------------------------------------------------------------
let onScreenSheetId = null;

// The open whose focus move has not happened yet. Kept apart from the id
// above because one open can produce more than one render before the
// frame runs (any other `store.set` in the same task re-renders the
// screen, and the node the animation frame captured is detached by then).
// The focus move belongs to the open, so it survives to whichever render
// is still on screen -- and happens exactly once.
let focusPendingFor = null;

function isFreshOpen(sheetId) {
  if (sheetId === onScreenSheetId) {
    return false;
  }
  onScreenSheetId = sheetId;
  return true;
}

function moveFocusIn(root, sheetId) {
  if (focusPendingFor !== sheetId) {
    return;
  }
  focusPendingFor = null;
  const titleEl = root.querySelector ? root.querySelector('.sheet #sheet-title') : null;
  if (titleEl && typeof titleEl.focus === 'function') {
    titleEl.focus();
  }
}

/**
 * Wires the backdrop tap-to-close and the Escape key, and un-does the
 * sheet/backdrop's initial `enter` class: on the next animation frame when
 * this is the sheet's first render (so the slide-up/fade-in transition
 * plays, and focus moves into the dialog), synchronously when the same
 * sheet is merely re-rendering. `onClose` is called with no arguments;
 * callers decide what "closed" means for their own state.
 *
 * @param {Element} root
 * @param {object} opts
 * @param {() => void} opts.onClose
 * @param {string|number|null} [opts.sheetId] - identifies the sheet being
 *   shown (null/absent when the screen has none). Without it every render
 *   counts as an open, which is 1.2.0's behaviour.
 */
export function bindSheet(root, { onClose, sheetId }) {
  on(root, '[data-sheet-close]', 'click', () => {
    onClose();
  });

  // Finding 28: a dialog that cannot be dismissed from the keyboard, and
  // never moved focus into itself, was a modal in look only. Scoped to the
  // sheet so the listener dies with the screen's offAll().
  on(root, '.sheet', 'keydown', (evt) => {
    if (evt.key === 'Escape') {
      evt.preventDefault();
      onClose();
    }
  });

  const sheetEl = root.querySelector ? root.querySelector('.sheet') : null;
  const backdropEl = root.querySelector ? root.querySelector('.backdrop') : null;

  if (!sheetEl && !backdropEl) {
    // Nothing open on this screen: the next sheet to appear is an open.
    onScreenSheetId = null;
    focusPendingFor = null;
    return;
  }

  const settle = () => {
    if (sheetEl && sheetEl.classList) sheetEl.classList.remove('enter');
    if (backdropEl && backdropEl.classList) backdropEl.classList.remove('enter');
  };

  // A caller that names no sheet gets 1.2.0's behaviour: every render is
  // an open.
  const fresh = sheetId === undefined ? true : isFreshOpen(sheetId);

  if (!fresh) {
    // Same sheet, new markup. Settling now -- in the task that wrote the
    // markup, before any paint -- is what keeps the 250ms slide from
    // replaying on a stepper tap. Focus only moves if this open's move is
    // still owed (a second render inside the opening frame); a tap inside
    // an open sheet leaves focus where it landed.
    settle();
    moveFocusIn(root, sheetId);
    return;
  }

  focusPendingFor = sheetId;
  const schedule = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (fn) => fn();
  schedule(() => {
    settle();
    moveFocusIn(root, sheetId);
  });
}
