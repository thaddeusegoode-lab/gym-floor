import { orderedWeek, nextUp, summary } from '../week.js';
import { startSession } from '../session.js';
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

function rowStatusHtml(item, isLocked) {
  if (isLocked) {
    return h`<span class="row-status muted">In another workout</span>`;
  }
  if (!item.done) return '';
  return h`<span class="row-status"><span class="check" aria-hidden="true">&#10003;</span><span class="muted">done</span></span>`;
}

// ---------------------------------------------------------------------------
// Week rail: the week at a glance in one 4px line -- done, where you are
// now, and which of the seven are recommended.
//
// This replaces a horizontal rail of seven 132x96 cards (finding 11). The
// cards duplicated the list below them exactly -- number, stacked groups,
// status -- so Home asked "which workout" twice, in 14 tap targets for
// seven workouts, and the strip's scroll-snap competed with the page scroll
// for the same thumb. The list was always the better picker; it is now the
// only one, and this is the glance.
//
// aria-hidden: every fact here is stated in words by the rows below, and
// the rail is not a control.
// ---------------------------------------------------------------------------
function railSegHtml(item, nowSlotIndex) {
  const classes = ['rail-seg'];
  if (item.done) {
    classes.push('done');
  } else if (item.slotIndex === nowSlotIndex) {
    classes.push('now');
  } else {
    classes.push(item.tier === 'rec' ? 'rec' : 'extra');
  }
  return h`<span class="${classes.join(' ')}"></span>`;
}

// ---------------------------------------------------------------------------
// A week row. Every row that has an action is a real <button> (finding 9):
// as a <div data-slot> the whole list was keyboard-inert and its press
// feedback did not match History's rows, which were buttons already.
//
// Three states, and the state decides the element:
//  - the active slot (next up, or the live one) is the one carrying the
//    64px primary, so the row *is* the button and the red slab sits inside
//    it -- a <button> inside a <button> is not markup;
//  - a row locked behind a live session elsewhere stays a button, so it is
//    reachable and announces itself, but says why and refuses the tap
//    (findings 1 and 14);
//  - a done slot has no action on Home at all (History owns the record), so
//    it is not a control. A <button> that does nothing is worse than a row
//    that is not one.
// ---------------------------------------------------------------------------
function renderRow(item, activeSlotIndex, isLive, liveSlotIndex) {
  const isActive = item.slotIndex === activeSlotIndex;
  const isLiveRow = isLive && item.slotIndex === liveSlotIndex;
  const isLocked = isLive && !isLiveRow;
  const words = wordsHtml(item.pairing);
  const groups = item.pairing.groups.join(' and ');
  const left = h`<span class="row-left"><span class="workout-num workout-num--lg">${String(item.n)}</span><span class="row-pairing">${raw(words)}</span></span>`;

  if (isActive) {
    const label = isLive ? 'Resume' : 'Start';
    return h`<button type="button" class="row next" data-slot="${item.slotIndex}" aria-label="${label} workout ${item.n}, ${groups}">
      <span class="row-top">${raw(left)}</span>
      <span class="btn-primary start-btn" aria-hidden="true">${label}</span>
    </button>`;
  }

  if (item.done) {
    return h`<div class="row done">
      ${raw(left)}
      ${raw(rowStatusHtml(item, isLocked))}
    </div>`;
  }

  if (isLocked) {
    return h`<button type="button" class="row locked" data-slot="${item.slotIndex}" aria-disabled="true" aria-label="Workout ${item.n}, ${groups}. Not available while another workout is open.">
      ${raw(left)}
      ${raw(rowStatusHtml(item, true))}
    </button>`;
  }

  return h`<button type="button" class="row" data-slot="${item.slotIndex}" aria-label="Open workout ${item.n}, ${groups}">
    ${raw(left)}
    ${raw(rowStatusHtml(item, false))}
  </button>`;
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
  const isLive = Boolean(state.live);
  const activeSlotIndex = isLive ? state.live.slotIndex : nextUp(slots);

  const recRows = rows.filter((row) => row.tier === 'rec');
  const extraRows = rows.filter((row) => row.tier !== 'rec');

  const liveSlotIndex = isLive ? state.live.slotIndex : null;

  const recHtml = recRows
    .map((row) => renderRow(row, activeSlotIndex, isLive, liveSlotIndex))
    .join('');
  const extraHtml = extraRows
    .map((row) => renderRow(row, activeSlotIndex, isLive, liveSlotIndex))
    .join('');
  const railHtml = rows.map((row) => railSegHtml(row, activeSlotIndex)).join('');

  return h`
    <div class="screen-home">
      <div class="home-top">WEEK ${weekN === null ? '–' : String(weekN)} &middot; ${String(done)} OF ${String(total)} RECOMMENDED</div>
      <div class="week-rail" aria-hidden="true">${raw(railHtml)}</div>
      <h1 class="home-head">This week</h1>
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
 * The whole state transition behind a Home tap, extracted so the bug it
 * closes can be tested without a DOM.
 *
 * `startSession` returns the state *unchanged* when a session is already
 * live -- it expects the caller to resume instead. The old handler read
 * that as success and navigated to `session` anyway, so with a session
 * open, tapping any other workout landed Henry inside the live one with no
 * message: the task he chose was impossible and the UI claimed otherwise.
 * The rendered row now says so (`locked`, `aria-disabled`), and this is the
 * second lock: no state change, no navigation, whatever the markup says.
 *
 * @param {object} state
 * @param {number} slotIndex
 * @param {number} now - ms timestamp
 * @returns {object|null} the next state, or null when the tap has no action
 */
export function slotTapAction(state, slotIndex, now) {
  if (state.live && state.live.slotIndex !== slotIndex) {
    return null;
  }
  return startSession(state, slotIndex, now);
}

/**
 * Wires up Home's interactions: tapping a not-done row (or its Start/Resume
 * button) starts/resumes that slot's session and navigates to it. The
 * Maxes/History/Edit week links used to live here too -- the bottom tab
 * bar (tabs.js, bound by app.js) replaces them.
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
}
