// Cardio card -- the one card type in a session with no rows of its own.
// A 20-minute timestamp-based timer, a machine picker, and a preview of
// the core cards that follow it.

import { h, raw, on } from './dom.js';
import { CARDIO, CORE, LIFTS } from '../program.js';
import { coachLines, cantHtml } from './coach.js';
import { pairingFor, pairingLabel } from '../week.js';
import { format } from '../timer.js';
import { capitalize } from './text.js';
import { renderTwoTap, isArmed } from './confirm.js';
import {
  activeLive,
  setCardioMachine,
  startCardio,
  pauseCardio,
  finishCardio,
  skipCard,
  advance,
  touch,
} from '../session.js';

const DONE_ENABLED_AFTER_MS = 5 * 60000;

function elapsedMs(card, now) {
  return card.cardioElapsedMs + (card.cardioStartedAt ? now - card.cardioStartedAt : 0);
}

function remainingMsFor(card, now) {
  return Math.max(0, (card.minutes || CARDIO.minutes) * 60000 - elapsedMs(card, now));
}

function doneEnabledFor(card, now) {
  const elapsed = elapsedMs(card, now);
  return elapsed >= DONE_ENABLED_AFTER_MS || remainingMsFor(card, now) === 0;
}

/**
 * Updates the rendered cardio card in place: the `.cardio-clock` countdown
 * and whether `Done` is showing. Touches nothing else -- no `innerHTML`, no
 * re-bind -- so the 1s tick never swaps the screen out from under a tap.
 *
 * @param {Element} root
 * @param {object} card - the cardio card currently rendered in `root`
 * @param {number} now - ms timestamp
 */
export function patchCardioClock(root, card, now) {
  const clock = root.querySelector('.cardio-clock');
  if (clock) {
    clock.textContent = format(remainingMsFor(card, now));
  }
  const earned = doneEnabledFor(card, now);
  const done = root.querySelector('[data-done]');
  if (done) {
    done.hidden = !earned;
  }
  // F5: revealing `Done` hands it the accent, so the timer control goes
  // quiet in the same tick -- two 64px red slabs 10px apart said nothing
  // about which one was next.
  const timer = root.querySelector('[data-primary]');
  if (timer && timer.classList && !card.coached) {
    timer.classList.toggle('btn-primary', !earned);
    timer.classList.toggle('btn-secondary', earned);
  }
}

function chipsHtml(card) {
  return CARDIO.machines
    .map((machine) => {
      const cls = machine === card.machine ? 'chip on' : 'chip';
      return h`<button type="button" class="${raw(cls)}" data-machine="${machine}">${capitalize(machine)}</button>`;
    })
    .join('');
}

// The most recent session that actually logged cardio. Same role as the
// lift card's "Last time" line: what you did here before.
function lastCardioLine(state) {
  const sessions = state.sessions || [];
  for (let i = sessions.length - 1; i >= 0; i--) {
    const cardio = sessions[i].cardio;
    if (cardio && cardio.minutes) {
      return `Last time ${capitalize(cardio.machine)} · ${cardio.minutes} min`;
    }
  }
  return 'First time';
}

function coreCardsFor(state) {
  return activeLive(state).cards.filter((c) => c.type === 'core');
}

// ---------------------------------------------------------------------------
// Progress strip: "<Group A> + <Group B> · n of total · Cardio". Exported
// so session.js's top bar can render it (it no longer lives inside the
// card itself).
// ---------------------------------------------------------------------------
export function cardioStrip(state, card) {
  const live = activeLive(state);
  const cardIndex = live.cards.indexOf(card);
  const total = live.cards.length;
  // F24: same rule as the lift card's strip -- the pairing leads, the card
  // type trails.
  const pairing = pairingFor(live.pairingId);
  return `${pairingLabel(pairing)} · ${cardIndex + 1} of ${total}${card.coached ? '' : ' · Cardio'}`;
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
 * @param {object} card - the open session's current card, type === 'cardio'
 * @param {object} opts
 * @param {number} opts.now - ms timestamp
 * @returns {string}
 */
export function renderCardio(state, card, { now }) {
  const remainingMs = remainingMsFor(card, now);
  const running = card.cardioStartedAt !== null;
  // F18: a finished cardio card still showed a clock and a `Start` that
  // restarted it, with nothing saying it was done.
  const cardioDone = card.cardioDone === true;
  // F19: a paused timer used to be indistinguishable from one never
  // started except by the frozen clock.
  const timerLabel = running ? 'Pause' : card.cardioElapsedMs > 0 ? 'Resume' : 'Start';

  // `Done` is always in the markup, `hidden` until it is earned, so the 1s
  // tick can reveal it with `patchCardioClock` instead of re-rendering.
  const earned = doneEnabledFor(card, now);
  const hiddenAttr = earned ? '' : ' hidden';
  if (card.coached) {
    return coachCardio(state, card, { remainingMs, cardioDone, timerLabel });
  }
  const doneHtml = h`<button type="button" class="btn-primary" data-done${raw(hiddenAttr)}>Done</button>`;

  // F5: one red per session screen, and red means the next thing to do.
  // Before five minutes that is the timer; after it, `Done`.
  const timerClass = earned ? 'btn-secondary' : 'btn-primary';
  const timerHidden = cardioDone ? ' hidden' : '';

  const restartHtml = renderTwoTap({
    id: 'restart-exercise',
    label: 'Restart cardio',
    confirmLabel: 'Tap again to restart',
    armed: isArmed(state, 'restart-exercise'),
  });

  // Same shape as every other card in the session: 34px name, tag line,
  // a 1:1 well, the last-time line, then the controls. A treadmill has no
  // mannequin, so the well carries the clock -- which is the card's body
  // either way, and a scoreboard panel is the North Star. Machine chips are
  // placed before the clock well so they are never the element directly
  // above the sticky primary band.
  return h`<div class="cardio-card">
    <h1 class="card-name">Cardio</h1>
    <div class="card-tag">${String(CARDIO.minutes)} min &middot; ${capitalize(card.machine)}</div>
    <div class="machine-chips">${raw(chipsHtml(card))}</div>
    <div class="clock-well"><span class="clock-label">${cardioDone ? 'Done' : 'Remaining'}</span><div class="cardio-clock">${format(remainingMs)}</div></div>
    <div class="card-last">${lastCardioLine(state)}</div>
    ${raw(thenCoreHtml(state))}
    <div class="card-primary">
      <button type="button" class="${raw(timerClass)}" data-primary${raw(timerHidden)}>${timerLabel}</button>
      ${raw(doneHtml)}
      <div class="quiet-links">
        <button type="button" class="link-block" data-skip>Skip exercise</button>
        <span class="dot" aria-hidden="true">&middot;</span>
        ${raw(restartHtml)}
      </div>
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------
// bind: wires up the rendered cardio card.
// ---------------------------------------------------------------------------

// A coach's cardio: the plan sets the minutes, the client picks the machine or
// the street, and `Mark done` never waits for the timer.
function coachCardio(state, card, { remainingMs, cardioDone, timerLabel }) {
  const timer = cardioDone
    ? ''
    : h`<button type="button" class="btn-secondary" data-primary>${timerLabel} timer</button>`;
  return h`<div class="cardio-card coached">
    <h1 class="card-name">${LIFTS[card.exerciseIds[0]].name}</h1>
    <div class="card-tag">${card.minutes} min</div>
    <div class="clock-well"><span class="clock-label">${cardioDone ? 'Done' : 'Remaining'}</span><div class="cardio-clock">${format(remainingMs)}</div></div>
    ${raw(coachLines(state, card))}
    <div class="card-primary">
      ${raw(timer)}
      <button type="button" class="btn-primary" data-finished>Mark done</button>
      ${raw(cantHtml())}
    </div>
  </div>`;
}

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
    act(store, (s) => setCardioMachine(s, activeLive(s).cardIndex, machine));
  });

  on(root, '[data-primary]', 'click', () => {
    act(store, (s) => {
      const live = activeLive(s);
      const card = live.cards[live.cardIndex];
      return card.cardioStartedAt !== null
        ? pauseCardio(s, Date.now())
        : startCardio(s, Date.now());
    });
  });

  on(root, '[data-cant]', 'click', (evt, el) => {
    act(store, (s) => advance(skipCard(s, activeLive(s).cardIndex, Date.now(), el.dataset.cant)));
  });

  on(root, '[data-done], [data-finished]', 'click', () => {
    act(store, (s) => advance(finishCardio(s, Date.now())));
  });

  on(root, '[data-skip]', 'click', () => {
    act(store, (s) => advance(skipCard(s, activeLive(s).cardIndex, Date.now())));
  });

  if (root.__tick) {
    clearInterval(root.__tick);
    root.__tick = null;
  }

  const openLive = activeLive(store.get());
  const card = openLive.cards[openLive.cardIndex];
  if (card.cardioStartedAt !== null) {
    root.__cardioLastRemaining = remainingMsFor(card, Date.now());
    root.__tick = setInterval(() => {
      const now = Date.now();
      const live = activeLive(store.get());
      const liveCard = live && live.cards[live.cardIndex];
      // Cardio can be a coached workout's last card, or its only one.
      if (!liveCard || liveCard.type !== 'cardio') {
        clearInterval(root.__tick);
        root.__tick = null;
        return;
      }
      const remainingMs = remainingMsFor(liveCard, now);
      const previous = root.__cardioLastRemaining;
      root.__cardioLastRemaining = remainingMs;

      // Normal second: patch the clock (and `Done`'s visibility) in place.
      patchCardioClock(root, liveCard, now);

      if (previous !== undefined && previous > 0 && remainingMs === 0) {
        if (navigator.vibrate) {
          navigator.vibrate(200);
        }
        // Zero is the one tick that needs the state written through.
        store.set((s2) => s2);
      }
    }, 1000);
  }
}
