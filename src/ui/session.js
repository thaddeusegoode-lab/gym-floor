// Session screen -- dispatches to whichever card is current (lift/
// superset/core, or cardio), or to the Done screen once the session is
// past its last card / was just finished.

import { h, raw, on } from './dom.js';
import { activeLive, completeSession, summaryFromLive, summaryFromSession } from '../session.js';
import { renderLiftCard, bindLiftCard, progressStrip } from './lift.js';
import { renderCardio, bindCardio, cardioStrip } from './cardio.js';
import { renderDone } from './done.js';

// ---------------------------------------------------------------------------
// Top bar: a quiet "‹ Week" back control (the session stays in
// state.lives, so Home shows Resume) plus, for a live card, the progress
// strip text that used to sit inside the card itself (lift.js/cardio.js).
// The Done screen gets the same bar with no center text.
// ---------------------------------------------------------------------------
function topbarHtml(center) {
  const centerHtml = center ? h`<div class="topbar-center">${center}</div>` : '';
  return h`<div class="topbar">
    <button type="button" class="back-btn" data-nav="home">&lsaquo; Week</button>
    ${raw(centerHtml)}
  </div>`;
}

/**
 * Renders the session screen: a top bar ("‹ Week" back control, plus the
 * current card's progress strip) above the current card (lift/superset/
 * core via `renderLiftCard`, cardio via `renderCardio`), the Done screen
 * once `cardIndex` is past the last card or a session was just finished,
 * or a "no session running" fallback (no top bar -- that path already has
 * its own "Back to home" button and nothing live to navigate away from).
 *
 * @param {object} state
 * @param {object} [params]
 * @returns {string}
 */
export function renderSession(state, params = {}) {
  const live = activeLive(state);

  if (live && live.cardIndex < live.cards.length) {
    const card = live.cards[live.cardIndex];
    if (card.type === 'cardio') {
      return topbarHtml(cardioStrip(state, card)) + renderCardio(state, card, { now: Date.now() });
    }
    return topbarHtml(progressStrip(state, card)) + renderLiftCard(state, card, { now: Date.now() });
  }

  if (live && live.cardIndex >= live.cards.length) {
    return topbarHtml(null) + renderDone(summaryFromLive(live, Date.now()));
  }

  const justFinishedId = state.ui && state.ui.justFinishedId;
  if (justFinishedId) {
    const session = state.sessions.find((s) => s.id === justFinishedId);
    if (session) {
      return topbarHtml(null) + renderDone(summaryFromSession(session));
    }
  }

  return h`<div class="session-empty">
    <p>No session running.</p>
    <button type="button" class="btn-primary" data-home>Back to home</button>
  </div>`;
}

/**
 * Wires up the session screen. Binds the top bar's "‹ Week" control
 * unconditionally (it is a no-op delegated listener when the bar is not
 * in the markup, e.g. the "no session running" fallback). If the live
 * session is past its last card, completes it (finishSession +
 * applyProgression) in one idempotent store update -- that update's own
 * re-render + rebind takes over from here. Otherwise delegates to
 * `bindCardio` or `bindLiftCard` for the current card, or wires the Done
 * / empty screen's "Back to home" button.
 *
 * @param {Element} root
 * @param {object} store
 * @param {object} nav
 */
export function bindSession(root, store, nav) {
  on(root, '[data-nav]', 'click', (evt, el) => {
    nav.go(el.dataset.nav);
  });

  const state = store.get();
  const live = activeLive(state);

  if (live && live.cardIndex >= live.cards.length) {
    store.set((s) => {
      const open = activeLive(s);
      return open
        ? { ...completeSession(s, Date.now()), ui: { ...(s.ui || {}), justFinishedId: open.id } }
        : s;
    });
    return;
  }

  if (live && live.cardIndex < live.cards.length) {
    const card = live.cards[live.cardIndex];
    if (card.type === 'cardio') {
      bindCardio(root, store, nav);
    } else {
      bindLiftCard(root, store, nav);
    }
    return;
  }

  on(root, '[data-home]', 'click', () => {
    store.set((s) => ({ ...s, ui: { ...(s.ui || {}), justFinishedId: null } }));
    nav.go('home');
  });
}
