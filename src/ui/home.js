import { orderedWeek, nextUp, summary } from '../week.js';
import { activeLive, startSession } from '../session.js';
import { h, raw, on } from './dom.js';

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
// recommended one. `next` tracks nextUp(slots) specifically (not the live
// slot) -- it marks what's up next regardless of whether a different slot
// is mid-session. `live`/`locked` are about the live session itself: the
// in-progress card stays tappable (to resume); every other card is locked
// (tapping it is a no-op, enforced in bindHome) while a session is open.
//
// Finding 12: a locked card shows one fact, not three -- the lock replaces
// "next"/"done"/the EXTRA tag entirely rather than layering on top of them.
// Finding 14: the lock is `--ground`/`--border`/`--muted` plus a status
// that says why, not opacity.
// ---------------------------------------------------------------------------
function cardStatusHtml(item, isLiveCard, isLocked) {
  if (isLiveCard) {
    return h`<span class="wk-resume">Resume</span>`;
  }
  if (item.done) {
    return h`<span class="check" aria-hidden="true">&#10003;</span>`;
  }
  if (isLocked) {
    return 'In another workout';
  }
  if (item.tier !== 'rec') {
    return h`<span class="wk-extra">EXTRA</span>`;
  }
  return '';
}

function renderCard(item, nextSlotIndex, isLive, liveSlotIndex) {
  const isLiveCard = isLive && item.slotIndex === liveSlotIndex;
  const isDone = item.done;
  const isLocked = isLive && !isLiveCard;
  const words = wordsHtml(item.pairing);
  const status = cardStatusHtml(item, isLiveCard, isLocked);
  const groups = item.pairing.groups.join(' and ');

  const classes = ['wk-card'];
  if (isLocked) {
    classes.push('locked');
  }
  if (item.done) {
    classes.push('done');
  }
  if (item.slotIndex === nextSlotIndex && !isLocked) {
    classes.push('next');
  }
  if (isLiveCard) {
    classes.push('live');
  }

  const ariaDisabled = (isLocked || isDone) ? ' aria-disabled="true"' : '';
  const dataSlot = (isDone) ? '' : ` data-slot="${item.slotIndex}"`;
  const ariaLabel = isLiveCard
    ? `Resume workout ${item.n}, ${groups}`
    : isLocked
      ? `Workout ${item.n}, ${groups}. Not available while another workout is open.`
      : isDone
        ? `Workout ${item.n}, ${groups}. Done.`
        : `Open workout ${item.n}, ${groups}`;

  return h`<button type="button" class="${classes.join(' ')}"${raw(dataSlot)}${raw(ariaDisabled)} aria-label="${ariaLabel}">
    <span class="workout-num">${String(item.n)}</span>
    <span class="wk-words row-pairing">${raw(words)}</span>
    <span class="wk-status">${raw(status)}</span>
  </button>`;
}

// ---------------------------------------------------------------------------
// A week row. The strip above is the picker now, so a row carries no
// action of its own: no data-slot, no button, no tap handler. The one
// exception is the active (next-up, or live) row, which still hosts the
// full-width Start/Resume primary -- that is a real <button> in its own
// right, and the one accent on Home.
// ---------------------------------------------------------------------------
function rowStatusHtml(item, isLockedElsewhere) {
  if (!item.done) return '';
  return h`<span class="row-status"><span class="check" aria-hidden="true">&#10003;</span></span>`;
}

function renderRow(item, activeSlotIndex, isLive) {
  const isActive = item.slotIndex === activeSlotIndex;
  const isLockedElsewhere = isLive && !isActive;
  const words = wordsHtml(item.pairing);
  const groups = item.pairing.groups.join(' and ');
  const left = h`<span class="row-left"><span class="workout-num workout-num--lg">${String(item.n)}</span><span class="row-pairing">${raw(words)}</span></span>`;

  if (isActive) {
    const label = isLive ? 'Resume' : 'Start';
    return h`<div class="row next">
      <span class="row-top">${raw(left)}</span>
      <button type="button" class="btn-primary start-btn" data-slot="${item.slotIndex}" aria-label="${label} workout ${item.n}, ${groups}">${label}</button>
    </div>`;
  }

  const classes = ['row'];
  if (isLockedElsewhere) {
    classes.push('locked');
  } else if (item.done) {
    classes.push('done');
  }

  return h`<div class="${classes.join(' ')}">
    ${raw(left)}
    ${raw(rowStatusHtml(item, isLockedElsewhere))}
  </div>`;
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
  const open = activeLive(state);
  const isLive = Boolean(open);
  const activeSlotIndex = isLive ? open.slotIndex : nextUp(slots);
  const liveSlotIndex = isLive ? open.slotIndex : null;
  const nextSlotIndex = nextUp(slots);

  const recRows = rows.filter((row) => row.tier === 'rec');
  const extraRows = rows.filter((row) => row.tier !== 'rec');

  const recHtml = recRows.map((row) => renderRow(row, activeSlotIndex, isLive)).join('');
  const extraHtml = extraRows.map((row) => renderRow(row, activeSlotIndex, isLive)).join('');
  const stripHtml = rows
    .map((row) => renderCard(row, nextSlotIndex, isLive, liveSlotIndex))
    .join('');

  return h`
    <div class="screen-home">
      <div class="home-top">WEEK ${weekN === null ? '–' : String(weekN)} &middot; ${String(done)} OF ${String(total)} RECOMMENDED</div>
      <h1 class="home-head">This week</h1>
      <div class="week-strip" role="group" aria-label="Workouts">${raw(stripHtml)}</div>
      <div class="week-list">
        <div class="label label--tight">RECOMMENDED</div>
        ${raw(recHtml)}
        <div class="label">EXTRA &middot; when you have the day</div>
        ${raw(extraHtml)}
      </div>
      <div class="week-foot muted">Week resets Monday.</div>
    </div>
  `;
}

/**
 * The whole state transition behind a strip-card tap, extracted so the bug
 * it closes can be tested without a DOM.
 *
 * `startSession` returns the state *unchanged* when a session is already
 * live -- it expects the caller to resume instead. With a session open,
 * tapping any other workout must not land Henry in it with no message: the
 * task he chose is impossible and the UI has to say so (finding 1).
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
  const open = activeLive(state);
  if (open && open.slotIndex !== slotIndex) {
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
 * Wires up Home's interactions: tapping a strip card, or the active row's
 * Start/Resume button, starts/resumes that slot's session and navigates to
 * it. The list rows below carry no action of their own. The Maxes/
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

  // Scrolls the strip so the next (or, if a session is live, the live)
  // card is in view -- without animating the page itself. `scrollIntoView`
  // is absent in some test/headless DOMs, hence the typeof guard.
  const strip = root.querySelector('.week-strip');
  const target = strip && (strip.querySelector('.wk-card.live') || strip.querySelector('.wk-card.next'));
  if (strip && target && typeof target.scrollIntoView === 'function') {
    const inView = isCardInView(target, strip);
    if (!inView) {
      target.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'instant' });
    }
  }
}
