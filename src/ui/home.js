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

  return h`
    <div class="screen-home">
      <div class="home-top">WEEK ${weekN === null ? '–' : String(weekN)} &middot; ${String(done)} OF ${String(total)} DONE</div>
      <h2 class="home-head">This week</h2>
      <div class="week-list">
        <div class="label">RECOMMENDED</div>
        ${raw(recHtml)}
        <div class="label">EXTRA &middot; when you have the day</div>
        ${raw(extraHtml)}
      </div>
      <div class="week-links">
        <span class="link" data-nav="editweek">Edit week</span><span class="sep">&middot;</span><span class="link" data-nav="maxes">Maxes</span><span class="sep">&middot;</span><span class="link" data-nav="history">History</span>
      </div>
      <div class="week-foot muted">Week resets Monday.</div>
    </div>
  `;
}

/**
 * Wires up Home's interactions: tapping a not-done row (or its Start/Resume
 * button) starts/resumes that slot's session and navigates to it; tapping
 * a nav link navigates to that screen.
 *
 * @param {Element} root
 * @param {object} store
 * @param {object} nav
 */
export function bindHome(root, store, nav) {
  on(root, '[data-slot]', 'click', (evt, el) => {
    const slotIndex = Number(el.dataset.slot);
    store.set((s) => startSession(s, slotIndex, Date.now()));
    nav.go('session');
  });

  on(root, '[data-nav]', 'click', (evt, el) => {
    nav.go(el.dataset.nav);
  });
}
