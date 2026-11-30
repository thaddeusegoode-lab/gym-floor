import { orderedWeek, nextUp, summary } from '../week.js';
import { activeLive, lastStatusForSlot, startSession } from '../session.js';
import { resetWeek } from '../reset.js';
import { h, raw, on } from './dom.js';
import { renderTwoTap, isArmed, bindTwoTap } from './confirm.js';

// ---------------------------------------------------------------------------
// WEEK <n>: state.week.key is 'YYYY-Www'; pull the two-digit week number.
// null key (e.g. before the very first ensureWeek) renders as an en dash.
// ---------------------------------------------------------------------------
function weekNumber(key) {
  if (!key) return null;
  const match = /-W(\d{2})$/.exec(key);
  return match ? Number(match[1]) : null;
}

function wordsHtml(pairing) {
  return pairing.groups.map((group) => h`<span class="word">${group}</span>`).join('');
}

// ---------------------------------------------------------------------------
// Week strip: Home's one picker. Seven tappable cards, in orderedWeek
// order, let Henry jump to any of the seven workouts, not just the
// recommended one. Nothing on this strip is unavailable because of
// something else: since 1.2.0 a workout in progress no longer blocks the
// other six, because the rack Henry can reach decides the order, not the
// app. Only a finished workout stops being a control, and it says so.
//
// `next` tracks nextUp(slots) specifically -- what is up next, regardless
// of what is mid-session. `live` is "this workout has a session waiting",
// and any number of cards can carry it. `open` is the single card the
// session screen has open, and it is only a scroll anchor (see bindHome).
//
// Finding 12: a card shows one fact, not three.
// ---------------------------------------------------------------------------
function cardStatusHtml(item, isInProgress, isPartial) {
  if (isInProgress) {
    return h`<span class="wk-resume">Resume</span>`;
  }
  if (item.done) {
    return h`<span class="check" aria-hidden="true">&#10003;</span>`;
  }
  // F4: a session saved as partial used to leave no trace here at all.
  // More specific than EXTRA, which is only a tier.
  if (isPartial) {
    return h`<span class="wk-partial">Partial</span>`;
  }
  if (item.tier !== 'rec') {
    return h`<span class="wk-extra">EXTRA</span>`;
  }
  return '';
}

function renderCard(item, nextSlotIndex, inProgress, openSlotIndex, partialSlots) {
  const isInProgress = inProgress.has(item.slotIndex);
  const isDone = item.done;
  const isPartial = !isDone && !isInProgress && partialSlots.has(item.slotIndex);
  const words = wordsHtml(item.pairing);
  const status = cardStatusHtml(item, isInProgress, isPartial);
  const groups = item.pairing.groups.join(' and ');

  const classes = ['wk-card'];
  if (isDone) {
    classes.push('done');
  }
  if (item.slotIndex === nextSlotIndex) {
    classes.push('next');
  }
  if (isInProgress) {
    classes.push('live');
  }
  if (item.slotIndex === openSlotIndex) {
    classes.push('open');
  }

  const ariaDisabled = isDone ? ' aria-disabled="true"' : '';
  const dataSlot = isDone ? '' : ` data-slot="${item.slotIndex}"`;
  const ariaLabel = isInProgress
    ? `Resume workout ${item.n}, ${groups}`
    : isDone
      ? `Workout ${item.n}, ${groups}. Done.`
      : isPartial
        ? `Open workout ${item.n}, ${groups}. Saved as partial.`
        : `Open workout ${item.n}, ${groups}`;

  return h`<button type="button" class="${classes.join(' ')}"${raw(dataSlot)}${raw(ariaDisabled)} aria-label="${ariaLabel}">
    <span class="workout-num">${String(item.n)}</span>
    <span class="wk-words row-pairing">${raw(words)}</span>
    <span class="wk-status">${raw(status)}</span>
  </button>`;
}

// ---------------------------------------------------------------------------
// A week row. The primary row hosts the full-width Start/Resume button --
// a real <button>, and the one accent on Home. Every other unfinished row
// is itself a button on its own slot (F6): they are the biggest,
// most thumb-natural targets on the screen, sitting directly under a row
// of the same shape that is the primary, so reading as controls and doing
// nothing was the lie. Same action as the strip card above
// (`slotTapAction`), plus a chevron so the affordance is honest. A done
// row is the one that stays a plain <div>: it has nothing to do.
//
// A row whose workout is in progress but is not the primary says `Resume`
// as a status, not as a second red: with up to seven workouts open at once,
// the One Voice Rule means one of them gets the button and the rest get a
// word.
// ---------------------------------------------------------------------------
function rowStatusWord(item, isInProgress, isPartial) {
  if (item.done) {
    return h`<span class="check" aria-hidden="true">&#10003;</span>`;
  }
  if (isInProgress) {
    return h`<span class="wk-resume">Resume</span>`;
  }
  if (isPartial) {
    return h`<span class="wk-partial">Partial</span>`;
  }
  return '';
}

function renderRow(item, primarySlotIndex, inProgress, partialSlots) {
  const isInProgress = inProgress.has(item.slotIndex);
  const isPartial = !item.done && !isInProgress && partialSlots.has(item.slotIndex);
  const isPrimary = !item.done && item.slotIndex === primarySlotIndex;
  const words = wordsHtml(item.pairing);
  const groups = item.pairing.groups.join(' and ');
  const left = h`<span class="row-left"><span class="workout-num workout-num--lg">${String(item.n)}</span><span class="row-pairing">${raw(words)}</span></span>`;

  if (isPrimary) {
    const label = isInProgress ? 'Resume' : 'Start';
    return h`<div class="row next">
      <span class="row-top">${raw(left)}</span>
      <button type="button" class="btn-primary start-btn" data-slot="${item.slotIndex}" aria-label="${label} workout ${item.n}, ${groups}">${label}</button>
    </div>`;
  }

  const word = rowStatusWord(item, isInProgress, isPartial);

  if (item.done) {
    return h`<div class="row done">
      ${raw(left)}
      <span class="row-status">${raw(word)}</span>
    </div>`;
  }

  const label = isInProgress
    ? `Resume workout ${item.n}, ${groups}`
    : isPartial
      ? `Open workout ${item.n}, ${groups}. Saved as partial.`
      : `Open workout ${item.n}, ${groups}`;

  return h`<button type="button" class="row" data-slot="${item.slotIndex}" aria-label="${label}">
    ${raw(left)}
    <span class="row-status">${raw(word)}<span class="chevron" aria-hidden="true">&rsaquo;</span></span>
  </button>`;
}

/**
 * The slotIndexes with a session waiting, as a Set of numbers (`state.lives`
 * is keyed by string, as every object is).
 *
 * @param {object} state
 * @returns {Set<number>}
 */
export function inProgressSlots(state) {
  return new Set(Object.keys(state.lives || {}).map(Number));
}

/**
 * The slotIndexes whose most recent session this week was saved as
 * partial, as a Set of numbers (F4). Read off the session records through
 * `lastStatusForSlot`, so last week's partials drop out with the week.
 *
 * @param {object} state
 * @param {object[]} rows - orderedWeek(state.week.slots)
 * @returns {Set<number>}
 */
export function partialSlotsFor(state, rows) {
  const partial = new Set();
  for (const row of rows) {
    if (lastStatusForSlot(state, row.slotIndex) === 'partial') {
      partial.add(row.slotIndex);
    }
  }
  return partial;
}

/**
 * Which row carries Home's one accent button: the workout on screen if one
 * is open, else the first one in progress (in `orderedWeek` order, so the
 * list reads top-down), else what is up next. Null when the week is done.
 *
 * @param {object} state
 * @param {object[]} rows - orderedWeek(state.week.slots)
 * @param {Set<number>} inProgress
 * @returns {number|null}
 */
export function primarySlot(state, rows, inProgress) {
  if (state.activeSlot !== null && state.activeSlot !== undefined) {
    return state.activeSlot;
  }
  const resumable = rows.find((row) => !row.done && inProgress.has(row.slotIndex));
  if (resumable) {
    return resumable.slotIndex;
  }
  return nextUp(state.week.slots);
}

/**
 * Renders the Home screen markup.
 *
 * @param {object} state
 * @param {object} [params]
 * @returns {string}
 */
export function renderHome(state, params = {}) {
  const slots = state.week.slots;
  const rows = orderedWeek(slots);
  const { done, total } = summary(slots);
  const weekN = weekNumber(state.week.key);
  const nextSlotIndex = nextUp(slots);
  const inProgress = inProgressSlots(state);
  const open = activeLive(state);
  const openSlotIndex = open ? open.slotIndex : null;
  const primarySlotIndex = primarySlot(state, rows, inProgress);
  const partialSlots = partialSlotsFor(state, rows);

  const recRows = rows.filter((row) => row.tier === 'rec');
  const extraRows = rows.filter((row) => row.tier !== 'rec');

  // F7: one in-progress workout is the Resume button; several need saying
  // out loud, because the picker only ever shows ~2.6 of the seven cards.
  const liveLine =
    inProgress.size > 1
      ? h`<div class="home-live muted">${String(inProgress.size)} workouts in progress</div>`
      : '';

  const recHtml = recRows
    .map((row) => renderRow(row, primarySlotIndex, inProgress, partialSlots))
    .join('');
  const extraHtml = extraRows
    .map((row) => renderRow(row, primarySlotIndex, inProgress, partialSlots))
    .join('');
  const stripHtml = rows
    .map((row) => renderCard(row, nextSlotIndex, inProgress, openSlotIndex, partialSlots))
    .join('');

  // F32 (1.4.0): a week nothing has touched yet has nothing to reset --
  // the control only earns its place once the week has a check or a
  // session in progress to discard.
  const weekUntouched = done === 0 && inProgress.size === 0;
  const resetHtml = weekUntouched
    ? ''
    : renderTwoTap({
        id: 'reset-week',
        label: 'Reset week',
        confirmLabel: 'Tap again to reset the week',
        armed: isArmed(state, 'reset-week'),
      });

  return h`
    <div class="screen-home">
      <div class="home-top">WEEK ${weekN === null ? '–' : String(weekN)} &middot; ${String(done)} OF ${String(total)} RECOMMENDED</div>
      <h1 class="home-head">This week</h1>
      ${raw(liveLine)}
      <div class="week-strip" role="group" aria-label="Workouts">${raw(stripHtml)}</div>
      <div class="week-list">
        <div class="label label--tight">RECOMMENDED</div>
        ${raw(recHtml)}
        <div class="label">EXTRA &middot; when you have the day</div>
        ${raw(extraHtml)}
      </div>
      ${raw(resetHtml)}
      <div class="week-foot muted">Week resets Monday.</div>
    </div>
  `;
}

/**
 * The whole state transition behind a strip-card tap, extracted so it can
 * be tested without a DOM. A finished workout is the only tap with no
 * action -- `startSession` starts the slot or resumes the session already
 * waiting there, whatever else is in progress.
 *
 * @param {object} state
 * @param {number} slotIndex
 * @param {number} now - ms timestamp
 * @returns {object|null} the next state, or null when the tap has no action
 */
export function slotTapAction(state, slotIndex, now) {
  const slot = state.week.slots[slotIndex];
  if (slot && slot.doneSessionId) {
    return null;
  }
  return startSession(state, slotIndex, now);
}

/**
 * Checks if a card is fully visible in the strip's viewport.
 *
 * @param {object} card - { offsetLeft, offsetWidth }
 * @param {object} strip - { scrollLeft, clientWidth }
 * @returns {boolean}
 */
export function isCardInView(card, strip) {
  return (
    card.offsetLeft >= strip.scrollLeft &&
    card.offsetLeft + card.offsetWidth <= strip.scrollLeft + strip.clientWidth
  );
}

/**
 * Wires up Home's interactions: tapping a strip card, or the primary row's
 * Start/Resume button, starts or resumes that slot's session and navigates
 * to it. The list rows below carry no action of their own. The Maxes/
 * History/Edit week links used to live here too -- the bottom tab bar
 * (tabs.js, bound by app.js) replaces them.
 *
 * @param {Element} root
 * @param {object} store
 * @param {object} nav
 */
export function bindHome(root, store, nav) {
  on(root, '[data-slot]', 'click', (evt, el) => {
    if (el.getAttribute('aria-disabled') === 'true') {
      return;
    }
    const slotIndex = Number(el.dataset.slot);
    let opened = false;
    store.set((s) => {
      const next = slotTapAction(s, slotIndex, Date.now());
      if (next === null) {
        return s;
      }
      opened = true;
      return next;
    });
    if (opened) {
      nav.go('session');
    }
  });

  // Scrolls the strip to the card Home is organised around: the workout
  // the session screen has open, else the first one in progress (DOM order
  // is orderedWeek order), else what is up next -- without animating the
  // page itself. `scrollIntoView` is absent in some test/headless DOMs,
  // hence the typeof guard.
  const strip = root.querySelector('.week-strip');
  const target =
    strip &&
    (strip.querySelector('.wk-card.open') ||
      strip.querySelector('.wk-card.live') ||
      strip.querySelector('.wk-card.next'));
  if (strip && target && typeof target.scrollIntoView === 'function') {
    const inView = isCardInView(target, strip);
    if (!inView) {
      target.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'instant' });
    }
  }

  // Registered last: a tap that performs its own action above (opening a
  // session) re-renders the screen before this listener's own "anything
  // else disarms" branch would otherwise also run for the same tap -- see
  // bindTwoTap's own doc comment.
  bindTwoTap(root, store, {
    'reset-week': (s) => resetWeek(s, Date.now()),
  });
}
