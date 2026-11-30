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

/**
 * Clears whatever is armed. Exported so `app.js`'s render-loop disarm (see
 * `nextArmState`) and `bindTwoTap`'s own 4s timeout both produce the exact
 * same state shape rather than two slightly different inline object
 * literals drifting apart later.
 *
 * @param {object} state
 * @returns {object}
 */
export function disarmState(state) {
  return { ...state, ui: { ...(state.ui || {}), twotap: null } };
}

/**
 * The pure decision behind `app.js`'s render-loop disarm. `bindTwoTap`
 * used to rely on registering an "any other tap disarms" listener last,
 * which never ran for a click whose own handler already re-rendered the
 * screen (a synchronous `store.set` that calls `offAll(root)` before this
 * listener's turn): the armed state then survived onto whatever rendered
 * next. This replaces that listener-order bet with one every render makes
 * for itself:
 *
 * - No arm in state at all (`twotap` is absent): 'none' -- nothing is
 *   armed, so there is no record to keep either.
 * - An arm whose `at` is not the one on record (a fresh arm -- the record
 *   is empty, or it is for an earlier arm entirely): 'arm'. This is the
 *   render the arm itself produced; note it down.
 * - The same arm as on record, and this render's `seq` is later than the
 *   one recorded: 'disarm'. Nothing about `twotap` changed, so some other
 *   action caused this render -- exactly the tap that used to slip past
 *   the old listener.
 * - The same arm as on record, and `seq` is not later (this is the
 *   arming render itself evaluating its own just-written record, or a
 *   stale re-check): 'keep'.
 *
 * @param {object} opts
 * @param {{id: string, at: number}|null|undefined} opts.twotap
 * @param {{at: number, seq: number}|null} opts.record - the arm last
 *   recorded by a previous render, or null if none is on record.
 * @param {number} opts.seq - this render's sequence number (a counter the
 *   caller increments once per render, so comparisons are by render, not
 *   by wall-clock time).
 * @returns {{ action: 'arm'|'keep'|'disarm'|'none', record: {at: number, seq: number}|null }}
 */
export function nextArmState({ twotap, record, seq }) {
  if (!twotap) {
    return { action: 'none', record: null };
  }
  if (!record || record.at !== twotap.at) {
    return { action: 'arm', record: { at: twotap.at, seq } };
  }
  if (seq > record.seq) {
    return { action: 'disarm', record: null };
  }
  return { action: 'keep', record };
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
 * clears the arm. A 4s timeout backs that up -- one `setTimeout` per arm,
 * cleared and replaced on every rebind via `root.__twotapTimer`, mirroring
 * `src/ui/lift.js`'s `root.__tick` -- so a control that is simply left
 * alone still reverts its label without another tap, by going through the
 * same `disarmState`.
 *
 * Call this once per screen, after every other `on(root, ...)` binding.
 * Previously the "any other tap disarms" branch below, registered last,
 * was *the* correctness guarantee: a tap that performed its own action
 * re-rendered the screen (a synchronous `store.set` that calls
 * `offAll(root)`), which could remove this very listener before its turn
 * came for that same click -- so the disarm never ran and the arm
 * survived onto whatever rendered next. It is still registered last as a
 * fast path (no need to wait for a render round-trip to clear an
 * unrelated tap), but correctness no longer depends on it: `app.js`'s
 * `renderCurrent` now disarms on the render itself, via the pure
 * `nextArmState` above, so the old listener-order race cannot resurface
 * it even when this branch does not run for a given click.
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
