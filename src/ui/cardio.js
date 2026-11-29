// Cardio card -- the one card type in a session with no rows of its own.
// A 20-minute timestamp-based timer, a machine picker, and a preview of
// the core cards that follow it.

import { h, raw, on } from './dom.js';
import { CARDIO, CORE } from '../program.js';
import { format } from '../timer.js';
import {
  setCardioMachine,
  startCardio,
  pauseCardio,
  finishCardio,
  skipCard,
  advance,
  touch,
} from '../session.js';

const DONE_ENABLED_AFTER_MS = 5 * 60000;

function capitalize(word) {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function elapsedMs(card, now) {
  return card.cardioElapsedMs + (card.cardioStartedAt ? now - card.cardioStartedAt : 0);
}

function chipsHtml(card) {
  return CARDIO.machines
    .map((machine) => {
      const cls = machine === card.machine ? 'chip on' : 'chip';
      return h`<button type="button" class="${raw(cls)}" data-machine="${machine}">${capitalize(machine)}</button>`;
    })
    .join('');
}

function coreCardsFor(state) {
  return state.live.cards.filter((c) => c.type === 'core');
}

function thenCoreHtml(state) {
  const coreCards = coreCardsFor(state);
  const names = coreCards.map((c) => c.exerciseIds.map((id) => CORE[id].name).join(', '));
  const rows = names.map((name) => h`<div class="core-name">${name}</div>`).join('');
  return h`<div class="then-core">Then core &middot; ${String(names.length)} exercises</div><div class="core-list">${raw(rows)}</div>`;
}

/**
 * Renders the cardio card: machine picker, countdown, Start/Pause,
 * conditional Done, Skip exercise, and a preview of the core cards next.
 *
 * @param {object} state
 * @param {object} card - state.live.cards[cardIndex], type === 'cardio'
 * @param {object} opts
 * @param {number} opts.now - ms timestamp
 * @returns {string}
 */
export function renderCardio(state, card, { now }) {
  const cardIndex = state.live.cards.indexOf(card);
  const total = state.live.cards.length;
  const strip = `Cardio · ${cardIndex + 1} of ${total}`;

  const elapsed = elapsedMs(card, now);
  const remainingMs = Math.max(0, CARDIO.minutes * 60000 - elapsed);
  const running = card.cardioStartedAt !== null;
  const primaryLabel = running ? 'Pause' : 'Start';
  const doneEnabled = elapsed >= DONE_ENABLED_AFTER_MS || remainingMs === 0;
  const doneHtml = doneEnabled
    ? h`<button type="button" class="btn-primary" data-done>Done</button>`
    : '';

  return h`<div class="cardio-card">
    <div class="progress-strip">${strip}</div>
    <h2 class="cardio-head">Cardio &middot; ${String(CARDIO.minutes)} min</h2>
    <div class="machine-chips">${raw(chipsHtml(card))}</div>
    <div class="cardio-clock">${format(remainingMs)}</div>
    <button type="button" class="btn-primary" data-primary>${primaryLabel}</button>
    ${raw(doneHtml)}
    <button type="button" class="link-block" data-skip>Skip exercise</button>
    ${raw(thenCoreHtml(state))}
  </div>`;
}

// ---------------------------------------------------------------------------
// bind: wires up the rendered cardio card.
// ---------------------------------------------------------------------------

function act(store, updater) {
  store.set((s) => touch(updater(s), Date.now()));
}

/**
 * Wires up a rendered cardio card: machine chips, Start/Pause, Done,
 * Skip exercise, and a 1s tick while the timer is running (vibrating once
 * when the countdown reaches zero).
 *
 * @param {Element} root
 * @param {object} store
 * @param {object} nav
 */
export function bindCardio(root, store, nav) {
  on(root, '[data-machine]', 'click', (evt, el) => {
    const machine = el.dataset.machine;
    act(store, (s) => setCardioMachine(s, s.live.cardIndex, machine));
  });

  on(root, '[data-primary]', 'click', () => {
    act(store, (s) => {
      const card = s.live.cards[s.live.cardIndex];
      return card.cardioStartedAt !== null
        ? pauseCardio(s, Date.now())
        : startCardio(s, Date.now());
    });
  });

  on(root, '[data-done]', 'click', () => {
    act(store, (s) => advance(finishCardio(s, Date.now())));
  });

  on(root, '[data-skip]', 'click', () => {
    act(store, (s) => advance(skipCard(s, s.live.cardIndex, Date.now())));
  });

  if (root.__tick) {
    clearInterval(root.__tick);
    root.__tick = null;
  }

  const card = store.get().live.cards[store.get().live.cardIndex];
  if (card.cardioStartedAt !== null) {
    root.__tick = setInterval(() => {
      const now = Date.now();
      const s = store.get();
      const liveCard = s.live.cards[s.live.cardIndex];
      const remainingMs = Math.max(0, CARDIO.minutes * 60000 - elapsedMs(liveCard, now));
      const previous = root.__cardioLastRemaining;
      if (previous !== undefined && previous > 0 && remainingMs === 0 && navigator.vibrate) {
        navigator.vibrate(200);
      }
      root.__cardioLastRemaining = remainingMs;
      store.set((s2) => s2);
    }, 1000);
  }
}
