// Session screen -- the exercise strip, plus whichever card is current
// (lift/superset/core, or cardio), or the Done screen once the session is
// past its last card / was just finished.

import { h, raw, on } from './dom.js';
import {
  activeLive,
  cardDone,
  completeSession,
  jumpTo,
  leaveSession,
  summaryFromLive,
  summaryFromSession,
} from '../session.js';
import { LIFTS, CORE } from '../program.js';
import { renderLiftCard, bindLiftCard, progressStrip } from './lift.js';
import { renderCardio, bindCardio, cardioStrip } from './cardio.js';
import { renderDone } from './done.js';
// Reused, not re-derived: the strip's "is this card already on screen"
// test is the same geometry question Home's week strip asks.
import { isCardInView } from './home.js';
import { renderTwoTap, isArmed, bindTwoTap } from './confirm.js';
import { restartExercise, restartWorkout } from '../reset.js';
import { renderLeft, bindLeft, unfinished, noteHtml, withNote } from './coach.js';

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

// ---------------------------------------------------------------------------
// Exercise strip: the session's own picker, in the week strip's grammar
// (number, short name, one state) at a smaller size. The eight cards used
// to be a fixed walk -- `Next exercise` was the only way through -- so a
// bench taken by someone else meant waiting. Every card is reachable, done
// or skipped included (`jumpTo` refuses nothing), because the gym floor
// decides the order.
// ---------------------------------------------------------------------------

// Two words, lift or core move: enough to tell `Barbell Bench` from
// `Dumbbell Incline` at arm's length, and F9 -- one word dropped the noun
// off `Side Plank` and `Mountain Climbers`. The 96px card clamps what
// does not fit to two lines with an ellipsis (.ex-label).
function firstWords(name, count) {
  return name.split(' ').slice(0, count).join(' ');
}

function exLabel(card) {
  if (card.type === 'superset') {
    return 'Superset';
  }
  if (card.type === 'cardio') {
    if (card.coached) return LIFTS[card.exerciseIds[0]].name;
    return 'Cardio';
  }
  if (card.type === 'core') {
    const core = CORE[card.exerciseIds[0]];
    return core ? firstWords(core.name, 2) : 'Core';
  }
  const lift = LIFTS[card.exerciseIds[0]];
  return lift ? firstWords(lift.name, 2) : 'Exercise';
}

// How many of a card's rows are checked, as `{ checked, total }`. Cardio
// has no rows of its own.
function rowProgress(card) {
  const rows = Array.isArray(card.rows) ? card.rows : [];
  return { checked: rows.filter((r) => r.checked).length, total: rows.length };
}

function exStateHtml(isSkipped, isDone, progress) {
  if (isSkipped) {
    return h`<span class="ex-skipped">skipped</span>`;
  }
  if (isDone) {
    return h`<span class="check" aria-hidden="true">&#10003;</span>`;
  }
  if (progress) {
    return h`<span class="ex-progress">${String(progress.checked)}/${String(progress.total)}</span>`;
  }
  return '';
}

function exCardHtml(card, cardIndex, currentIndex) {
  const label = exLabel(card);
  const isCurrent = cardIndex === currentIndex;
  const isSkipped = Boolean(card.skipped);
  const isDone = !isSkipped && cardDone(card);

  // F10: a card with some rows logged used to be byte-identical to one
  // never opened, and working out of order is the strip's whole point.
  const progress = rowProgress(card);
  const isStarted = !isSkipped && !isDone && progress.checked > 0;

  // One state per card, most specific first -- the same "one fact at a
  // time" rule the week strip's cards follow.
  const classes = ['ex-card'];
  if (isCurrent) {
    classes.push('current');
  }
  if (isSkipped) {
    classes.push('skipped');
  } else if (isDone) {
    classes.push('done');
  } else if (isStarted) {
    classes.push('started');
  }

  const stateWord = isSkipped
    ? '. Skipped.'
    : isDone
      ? '. Done.'
      : isStarted
        ? `. ${progress.checked} of ${progress.total} sets.`
        : '';
  const ariaCurrent = isCurrent ? ' aria-current="step"' : '';

  return h`<button type="button" class="${classes.join(' ')}" data-card="${cardIndex}"${raw(ariaCurrent)} aria-label="Exercise ${String(cardIndex + 1)}, ${label}${stateWord}">
    <span class="workout-num">${String(cardIndex + 1)}</span>
    <span class="ex-label">${label}</span>
    <span class="ex-state">${raw(exStateHtml(isSkipped, isDone, isStarted ? progress : null))}</span>
  </button>`;
}

/**
 * The exercise strip for a live session. `currentIndex` is -1 on the Done
 * screen, where the strip still says what the session held but nothing is
 * current any more.
 *
 * @param {object} live
 * @param {number} currentIndex
 * @returns {string}
 */
function exStripHtml(live, currentIndex) {
  const cards = live.cards.map((card, i) => exCardHtml(card, i, currentIndex)).join('');
  return h`<div class="ex-strip" role="group" aria-label="Exercises">${raw(cards)}</div>`;
}

// A quiet way out for a session worked out of order: jumping around can
// leave every card resolved without ever advancing past the last one, and
// `Next exercise` is not on the card he happens to be standing at.
function finishLinkHtml(live) {
  if (!live.cards.every(cardDone)) {
    return '';
  }
  return h`<button type="button" class="link-block finish-link" data-finish>Finish workout</button>`;
}

// A small muted way to throw the whole workout away and start it fresh --
// under the strip rather than inside either card type's own band, since it
// applies the same way whichever card (lift/superset/core/cardio) is
// current.
function restartWorkoutHtml(state) {
  return h`<div class="restart-workout-row">${raw(
    renderTwoTap({
      id: 'restart-workout',
      label: 'Restart workout',
      confirmLabel: 'Tap again to restart the workout',
      armed: isArmed(state, 'restart-workout'),
      tone: 'danger',
    })
  )}</div>`;
}

/**
 * Renders the session screen: a top bar ("‹ Week" back control, plus the
 * current card's progress strip), the exercise strip, then the current card
 * (lift/superset/core via `renderLiftCard`, cardio via `renderCardio`) and
 * -- once nothing is outstanding -- a quiet `Finish workout` link. Past the
 * last card (or right after a session was finished) it is the Done screen
 * instead, and otherwise a "no session running" fallback (no top bar: that
 * path already has its own "Back to home" button and nothing live to
 * navigate away from).
 *
 * @param {object} state
 * @param {object} [params]
 * @returns {string}
 */
export function renderSession(state, params = {}) {
  const live = activeLive(state);

  if (live && live.cardIndex < live.cards.length) {
    const card = live.cards[live.cardIndex];
    const isCardio = card.type === 'cardio';
    // The strip belongs to the screen, not the card, so it sits between
    // the bar and whichever card is showing.
    return (
      topbarHtml(isCardio ? cardioStrip(state, card) : progressStrip(state, card)) +
      exStripHtml(live, live.cardIndex) +
      (state.coach ? '' : restartWorkoutHtml(state)) +
      (isCardio
        ? renderCardio(state, card, { now: Date.now() })
        : renderLiftCard(state, card, { now: Date.now() })) +
      finishLinkHtml(live)
    );
  }

  if (live && state.coach && unfinished(live) > 0) {
    return topbarHtml(null) + exStripHtml(live, -1) + renderLeft(live);
  }

  if (live && live.cardIndex >= live.cards.length) {
    return (
      topbarHtml(null) + exStripHtml(live, -1) + renderDone(summaryFromLive(live, Date.now()))
    );
  }

  const justFinishedId = state.ui && state.ui.justFinishedId;
  if (justFinishedId) {
    const session = state.sessions.find((s) => s.id === justFinishedId);
    if (session) {
      return (
        topbarHtml(null) +
        renderDone(summaryFromSession(session), state.coach ? noteHtml(state.coach.from) : '')
      );
    }
  }

  return h`<div class="session-empty">
    <p>No session running.</p>
    <button type="button" class="btn-primary" data-home>Back to home</button>
  </div>`;
}

/**
 * Wires up the session screen. Binds, unconditionally (they are no-op
 * delegated listeners when the markup is not there, e.g. the "no session
 * running" fallback): the top bar's "‹ Week" control, which closes the
 * screen but not the session (`leaveSession`, so Home offers Resume); the
 * exercise strip, where any card jumps straight to that exercise; and the
 * `Finish workout` link, which lands on the Done screen the same way
 * advancing past the last card does.
 *
 * If the live session is past its last card, completes it (finishSession +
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
    // Navigate first: clearing `activeSlot` before leaving would re-render
    // this screen into its "no session running" fallback on the way out.
    nav.go(el.dataset.nav);
    store.set((s) => leaveSession(s));
  });

  on(root, '[data-card]', 'click', (evt, el) => {
    const cardIndex = Number(el.dataset.card);
    store.set((s) => jumpTo(s, cardIndex, Date.now()));
  });

  on(root, '[data-finish]', 'click', () => {
    store.set((s) => {
      const open = activeLive(s);
      return open ? jumpTo(s, open.cards.length, Date.now()) : s;
    });
  });

  scrollCurrentIntoView(root);

  const state = store.get();
  const live = activeLive(state);

  if (live && live.cardIndex >= live.cards.length && state.coach && unfinished(live) > 0) {
    bindLeft(root, store);
    return;
  }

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
    // Registered last (after bindCardio/bindLiftCard's own `on(...)`
    // calls) -- see bindTwoTap's own doc comment. One call covers both
    // controls this screen can show: `restart-exercise` works on whichever
    // card type is current (restartExercise branches on it internally),
    // and `restart-workout` rebuilds the whole live session.
    bindTwoTap(root, store, {
      'restart-exercise': (s) => restartExercise(s, Date.now()),
      'restart-workout': (s) => restartWorkout(s, Date.now()),
    });
    return;
  }

  on(root, '[data-home]', 'click', () => {
    store.set((s) => {
      const next = s.coach ? withNote(s, root) : s;
      return { ...next, ui: { ...(next.ui || {}), justFinishedId: null } };
    });
    nav.go('home');
  });
}

// Keeps the current exercise visible after a jump that scrolled it out of
// the strip (or a resume onto card 7). Same two-step as Home's week strip:
// only scroll when the card is not already fully in view, and never
// animate the page itself. `scrollIntoView` is absent in some
// test/headless DOMs, hence the typeof guard.
function scrollCurrentIntoView(root) {
  const strip = root.querySelector('.ex-strip');
  const target = strip && strip.querySelector('.ex-card.current');
  if (!strip || !target || typeof target.scrollIntoView !== 'function') {
    return;
  }
  if (!isCardInView(target, strip)) {
    target.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'instant' });
  }
}
