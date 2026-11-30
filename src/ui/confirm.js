// Shared two-tap confirm control (1.4.0). Every reset/restart action in
// the app uses this: no confirm dialog (PRODUCT.md bans one in a session,
// and every other screen follows the same rule by convention), no toast --
// a first tap relabels the control to say what a second tap within 4s will
// do, and a second tap anywhere else, or 4s of nothing, quietly reverts it.
// Reuses the recovery screen's `armed` idea (src/ui/app.js's
// `renderRecovery`), generalized into a component five screens share.

import { h, on } from './dom.js';

const ARM_MS = 4000;

/**
 * Whether `id` is the one currently armed, and still within its 4s window.
 * Time-aware rather than a bare id check, so a stale arm (e.g. one whose
 * cleanup timer was cancelled by navigating to a different screen before
 * it fired -- see `bindTwoTap`) never reads as armed past its own window,
 * even if nothing ever explicitly disarmed it.
 *
 * @param {object} state
 * @param {string} id
 * @param {number} [now] - ms timestamp, defaults to Date.now()
 * @returns {boolean}
 */
export function isArmed(state, id, now = Date.now()) {
  const twotap = state.ui && state.ui.twotap;
  return Boolean(twotap && twotap.id === id && now - twotap.at <= ARM_MS);
}

function armState(state, id, now) {
  return { ...state, ui: { ...(state.ui || {}), twotap: { id, at: now } } };
}

function disarmState(state) {
  return { ...state, ui: { ...(state.ui || {}), twotap: null } };
}

/**
 * The pure state transition behind one tap on the two-tap control named
 * `id`. Not armed (or armed for a different id, or armed too long ago):
 * arms it, fires nothing. Armed for this id within 4s: calls
 * `handlers[id](state)`, clears the arm, and reports that it fired.
 *
 * @param {object} state
 * @param {string} id
 * @param {number} now - ms timestamp
 * @param {Object<string, (state: object) => object>} handlers
 * @returns {{ state: object, fired: boolean }}
 */
export function twoTapAction(state, id, now, handlers) {
  if (isArmed(state, id, now)) {
    const handler = handlers && handlers[id];
    const next = handler ? handler(state) : state;
    return { state: disarmState(next), fired: true };
  }
  return { state: armState(state, id, now), fired: false };
}

/**
 * Renders one two-tap control: a single 44px-minimum `<button>`, quiet text
 * by default, reading `label` normally and `confirmLabel` once armed.
 * `tone: 'danger'` colours the text `--accent-soft` -- never a fill, so the
 * page's own primary stays the only accent block (DESIGN's Two-Token Red).
 *
 * @param {object} opts
 * @param {string} opts.id
 * @param {string} opts.label
 * @param {string} opts.confirmLabel
 * @param {boolean} opts.armed
 * @param {'quiet'|'danger'} [opts.tone]
 * @returns {string}
 */
export function renderTwoTap({ id, label, confirmLabel, armed, tone = 'quiet' }) {
  const classes = ['two-tap'];
  if (armed) classes.push('armed');
  if (tone === 'danger') classes.push('danger');
  const text = armed ? confirmLabel : label;
  return h`<button type="button" class="${classes.join(' ')}" data-twotap="${id}">${text}</button>`;
}

/**
 * Wires every `[data-twotap]` control under `root` to the shared arm/fire/
 * disarm behaviour: a first tap arms (`store.set`, `ui.twotap = { id, at }`),
 * a second tap on the same one within 4s calls `handlers[id](state)` and
 * clears the arm, and any other tap (a different control, or anywhere
 * else on the screen) disarms immediately. A 4s timeout backs that up --
 * one `setTimeout` per arm, cleared and replaced on every rebind via
 * `root.__twotapTimer`, mirroring `src/ui/lift.js`'s `root.__tick` --
 * so a control that is simply left alone still reverts its label without
 * another tap.
 *
 * Call this once per screen, after every other `on(root, ...)` binding:
 * registered last, a tap that performs its own action (and so re-renders
 * the screen) completes that action before this listener would otherwise
 * also run; `isArmed`'s own 4s window is what guarantees the control never
 * reads as armed past its moment either way.
 *
 * @param {Element} root
 * @param {object} store
 * @param {Object<string, (state: object) => object>} handlers
 */
export function bindTwoTap(root, store, handlers) {
  if (root.__twotapTimer) {
    clearTimeout(root.__twotapTimer);
    root.__twotapTimer = null;
  }

  on(root, '*', 'click', (evt, matched) => {
    const button = matched && matched.closest ? matched.closest('[data-twotap]') : null;

    if (root.__twotapTimer) {
      clearTimeout(root.__twotapTimer);
      root.__twotapTimer = null;
    }

    if (!button) {
      if (store.get().ui && store.get().ui.twotap) {
        store.set((s) => disarmState(s));
      }
      return;
    }

    const id = button.dataset.twotap;
    store.set((s) => twoTapAction(s, id, Date.now(), handlers).state);

    const after = store.get();
    if (after.ui && after.ui.twotap && after.ui.twotap.id === id) {
      root.__twotapTimer = setTimeout(() => {
        store.set((s) => (isArmed(s, id) ? disarmState(s) : s));
        root.__twotapTimer = null;
      }, ARM_MS);
    }
  });
}
