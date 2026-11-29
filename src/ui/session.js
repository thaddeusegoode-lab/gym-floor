// Session screen -- dispatches to whichever card is current (lift/
// superset/core, or cardio), or to the Done screen once the session is
// past its last card / was just finished.

import { h, on } from './dom.js';
import { completeSession, summaryFromLive, summaryFromSession } from '../session.js';
import { renderLiftCard, bindLiftCard } from './lift.js';
import { renderCardio, bindCardio } from './cardio.js';
import { renderDone } from './done.js';

/**
 * Renders the session screen: the current card (lift/superset/core via
 * `renderLiftCard`, cardio via `renderCardio`), the Done screen once
 * `cardIndex` is past the last card or a session was just finished, or a
 * "no session running" fallback.
 *
 * @param {object} state
 * @param {object} [params]
 * @returns {string}
 */
export function renderSession(state, params = {}) {
  const live = state.live;

  if (live && live.cardIndex < live.cards.length) {
    const card = live.cards[live.cardIndex];
    if (card.type === 'cardio') {
      return renderCardio(state, card, { now: Date.now() });
    }
    return renderLiftCard(state, card, { now: Date.now() });
  }

  if (live && live.cardIndex >= live.cards.length) {
    return renderDone(summaryFromLive(live, Date.now()));
  }

  const justFinishedId = state.ui && state.ui.justFinishedId;
  if (justFinishedId) {
    const session = state.sessions.find((s) => s.id === justFinishedId);
    if (session) {
      return renderDone(summaryFromSession(session));
    }
  }

  return h`<div class="session-empty">
    <p>No session running.</p>
    <button type="button" class="btn-primary" data-home>Back to home</button>
  </div>`;
}

/**
 * Wires up the session screen. If the live session is past its last
 * card, completes it (finishSession + applyProgression) in one
 * idempotent store update -- that update's own re-render + rebind takes
 * over from here. Otherwise delegates to `bindCardio` or `bindLiftCard`
 * for the current card, or wires the Done / empty screen's "Back to
 * home" button.
 *
 * @param {Element} root
 * @param {object} store
 * @param {object} nav
 */
export function bindSession(root, store, nav) {
  const state = store.get();

  if (state.live && state.live.cardIndex >= state.live.cards.length) {
    store.set((s) =>
      s.live
        ? { ...completeSession(s, Date.now()), ui: { ...(s.ui || {}), justFinishedId: s.live.id } }
        : s
    );
    return;
  }

  if (state.live && state.live.cardIndex < state.live.cards.length) {
    const card = state.live.cards[state.live.cardIndex];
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
