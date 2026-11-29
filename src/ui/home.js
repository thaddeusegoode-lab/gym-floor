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

function statusHtml(item) {
  if (!item.done) return '';
  return h`<div class="row-status"><span class="check">&#10003;</span><span class="muted">done</span></div>`;
}

// ---------------------------------------------------------------------------
// Week strip: seven tappable cards above the list, letting Henry jump to
// any workout instead of only following RECOMMENDED order. `next` tracks
// nextUp(slots) specifically (not the live slot) -- the accent border marks
// what's up next regardless of whether a different slot is mid-session.
// `live`/`locked` are about the live session: the in-progress card stays
// tappable (to resume), every other card is locked (tapping it is a no-op,
// enforced in bindHome) while a session is open.
// ---------------------------------------------------------------------------
function cardStatusHtml(item, isLiveCard) {
  if (isLiveCard) {
    return h`<span class="wk-resume">Resume</span>`;
  }
  if (item.done) {
    return h`<span class="check">&#10003;</span>`;
  }
  if (item.tier !== 'rec') {
    return h`<span class="wk-extra">EXTRA</span>`;
  }
  return '';
}

function renderCard(item, nextSlotIndex, isLive, liveSlotIndex) {
  const isLiveCard = isLive && item.slotIndex === liveSlotIndex;
  const isLocked = isLive && !isLiveCard;
  const words = wordsHtml(item.pairing);
  const status = cardStatusHtml(item, isLiveCard);

  const classes = ['wk-card'];
  if (item.done) classes.push('done');
  if (item.slotIndex === nextSlotIndex) classes.push('next');
  if (isLiveCard) classes.push('live');
  if (isLocked) classes.push('locked');

  const ariaDisabled = isLocked ? ' aria-disabled="true"' : '';

  return h`<button type="button" class="${classes.join(' ')}" role="listitem" data-slot="${item.slotIndex}"${raw(ariaDisabled)}>
    <span class="wk-num">${String(item.n)}</span>
    <span class="wk-words">${raw(words)}</span>
    <span class="wk-status">${raw(status)}</span>
  </button>`;
}

function renderRow(item, activeSlotIndex, isLive) {
  const isActive = item.slotIndex === activeSlotIndex;
  const words = wordsHtml(item.pairing);
  const slotAttr = item.done ? '' : ` data-slot="${item.slotIndex}"`;

  if (isActive) {
    const label = isLive ? 'Resume' : 'Start';
    return h`<div class="row next"${raw(slotAttr)}>
      <div class="row-top"><div class="row-left"><span class="row-num">${String(item.n)}</span><span class="row-pairing">${raw(words)}</span></div></div>
      <button type="button" class="btn-primary start-btn">${label}</button>
    </div>`;
  }

  return h`<div class="row${item.done ? ' done' : ''}"${raw(slotAttr)}>
    <div class="row-left"><span class="row-num">${String(item.n)}</span><span class="row-pairing">${raw(words)}</span></div>
    ${raw(statusHtml(item))}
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
  const isLive = Boolean(state.live);
  const activeSlotIndex = isLive ? state.live.slotIndex : nextUp(slots);

  const recRows = rows.filter((row) => row.tier === 'rec');
  const extraRows = rows.filter((row) => row.tier !== 'rec');

  const recHtml = recRows.map((row) => renderRow(row, activeSlotIndex, isLive)).join('');
  const extraHtml = extraRows.map((row) => renderRow(row, activeSlotIndex, isLive)).join('');

  const nextSlotIndex = nextUp(slots);
  const liveSlotIndex = isLive ? state.live.slotIndex : null;
  const stripHtml = rows
    .map((row) => renderCard(row, nextSlotIndex, isLive, liveSlotIndex))
    .join('');

  return h`
    <div class="screen-home">
      <div class="home-top">WEEK ${weekN === null ? '–' : String(weekN)} &middot; ${String(done)} OF ${String(total)} DONE</div>
      <h2 class="home-head">This week</h2>
      <div class="week-strip" role="list">${raw(stripHtml)}</div>
      <div class="week-list">
        <div class="label">RECOMMENDED</div>
        ${raw(recHtml)}
        <div class="label">EXTRA &middot; when you have the day</div>
        ${raw(extraHtml)}
      </div>
      <div class="week-foot muted">Week resets Monday.</div>
    </div>
  `;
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
    store.set((s) => startSession(s, slotIndex, Date.now()));
    nav.go('session');
  });

  // Scrolls the strip so the next (or, if a session is live, the live)
  // card is in view -- without animating the page itself. `scrollIntoView`
  // is absent in some test/headless DOMs, hence the typeof guard.
  const strip = root.querySelector('.week-strip');
  const target = strip && (strip.querySelector('.wk-card.live') || strip.querySelector('.wk-card.next'));
  if (strip && target && typeof target.scrollIntoView === 'function') {
    const inView =
      target.offsetLeft >= strip.scrollLeft && target.offsetLeft < strip.scrollLeft + strip.clientWidth;
    if (!inView) {
      target.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'instant' });
    }
  }
}
