// Pure state transitions behind every reset/restart control (1.4.0). Each
// function takes the whole state and returns a new one -- never mutates,
// never touches storage or the DOM. The two-tap control (src/ui/confirm.js)
// calls these on the second tap; `src/ui/*.js` renders the controls and
// wires them.

import { DEFAULT_WEEK } from './program.js';
import { weekKey } from './week.js';
import { defaultState } from './schema.js';
import { activeLive, touch, startSession } from './session.js';

/**
 * Home's "Reset week": every slot's doneSessionId clears, every in-
 * progress session (any slot) is dropped, and the week re-keys to `now` --
 * the same shape ensureWeek produces on a real rollover. `sessions` (the
 * logged history) is untouched; resetting the week is about what is left
 * to do this week, not what already happened.
 *
 * @param {object} state
 * @param {number} now - ms timestamp
 * @returns {object} new state
 */
export function resetWeek(state, now) {
  return {
    ...state,
    week: {
      ...state.week,
      key: weekKey(new Date(now)),
      slots: state.week.slots.map((slot) => ({ ...slot, doneSessionId: null })),
    },
    lives: {},
    activeSlot: null,
  };
}

/**
 * Edit week's "Reset to default week": every slot's pairing and tier
 * revert to DEFAULT_WEEK (by position), doneSessionId clears along with
 * them, and every live session drops -- a slot that was mid-workout may
 * now mean a different pairing entirely, so there is nothing sane to keep
 * it open on.
 *
 * @param {object} state
 * @returns {object} new state
 */
export function resetWeekLayout(state) {
  return {
    ...state,
    week: {
      ...state.week,
      slots: DEFAULT_WEEK.map((s) => ({ ...s, doneSessionId: null })),
    },
    lives: {},
    activeSlot: null,
  };
}

/**
 * Maxes' "Reset to starting weights": every max reverts to the seeded
 * anchors (defaultState's bench/squat), every earned adjust and streak
 * clears, and `setupDone` drops back to false so the next boot (or the
 * caller's own `nav.go('setup')`) opens the Starting weights screen.
 *
 * @param {object} state
 * @returns {object} new state
 */
export function resetMaxes(state) {
  const defaults = defaultState();
  return {
    ...state,
    maxes: defaults.maxes,
    adjusts: {},
    streaks: {},
    setupDone: false,
  };
}

/**
 * Session's "Restart exercise" (lift/superset/core) / "Restart cardio"
 * (cardio): resets the active live's *current* card back to never-started,
 * without touching any other card. A lift/superset/core card's rows go
 * back to unchecked, un-skipped, and their prescribed weight/reps; a
 * cardio card's timer fields clear instead, since it carries no rows.
 * No-op if there is no live session or current card.
 *
 * @param {object} state
 * @param {number} now - ms timestamp
 * @returns {object} new state
 */
export function restartExercise(state, now) {
  const live = activeLive(state);
  if (!live) {
    return state;
  }
  const cardIndex = live.cardIndex;
  const card = live.cards[cardIndex];
  if (!card) {
    return state;
  }

  const nextCard =
    card.type === 'cardio'
      ? { ...card, cardioStartedAt: null, cardioElapsedMs: 0, cardioDone: false }
      : {
          ...card,
          skipped: false,
          skippedAt: null,
          rows: card.rows.map((row) => ({
            ...row,
            checked: false,
            checkedAt: null,
            restEndsAt: null,
            weight: row.prescribedWeight,
            reps: row.prescribedReps,
          })),
        };

  const cards = live.cards.map((c, i) => (i === cardIndex ? nextCard : c));
  const next = { ...state, lives: { ...state.lives, [state.activeSlot]: { ...live, cards } } };
  return touch(next, now);
}

/**
 * Session's "Restart workout": the active live rebuilt from scratch for
 * the same slot -- same as removing it and calling `startSession` again
 * -- so every card is fresh, `cardIndex` is 0, and nothing is checked.
 * `activeSlot` is kept (the screen stays open on the same workout). No-op
 * if there is no active slot.
 *
 * @param {object} state
 * @param {number} now - ms timestamp
 * @returns {object} new state
 */
export function restartWorkout(state, now) {
  const slotIndex = state.activeSlot;
  if (slotIndex === null || slotIndex === undefined) {
    return state;
  }
  const { [slotIndex]: _removed, ...restLives } = state.lives;
  return startSession({ ...state, lives: restLives }, slotIndex, now);
}

/**
 * History's "Clear history": drops every logged session. Everything else
 * (maxes, the current week, any session in progress) is untouched.
 *
 * @param {object} state
 * @returns {object} new state
 */
export function clearHistory(state) {
  return { ...state, sessions: [] };
}
