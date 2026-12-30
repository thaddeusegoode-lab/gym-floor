// History screen: a list of past sessions (newest first), a session's own
// detail (every exercise's logged sets, including skips), and a per-lift
// trend (inline SVG of max weight per session). Also owns export (JSON
// download, with a textarea+Copy fallback when `download` is unsupported)
// and import (file picker -> parse -> one confirm before replacing state).
//
// Not mocked in mockup-v4.html -- kept plain: dark rows like Home, a
// detail list, a small inline SVG line.

import { h, raw, on } from './dom.js';
import { LIFTS, CORE, CORE_POOL } from '../program.js';
import { summaryFromSession } from '../session.js';
import { formatDuration } from '../timer.js';
import { capitalize, plural } from './text.js';
import { serialize, parseImport, maxTrend, exportFilename, exportStrategy } from '../export.js';
import { renderTwoTap, isArmed, bindTwoTap } from './confirm.js';
import { clearHistory } from '../reset.js';

// ---------------------------------------------------------------------------
// historyUi / setUiHistory: transient state lives in state.ui.history, not
// params -- mirrors Edit week's state.ui.editweek.sheet and Maxes'
// state.ui.maxes (see editweek.js / maxes.js).
// ---------------------------------------------------------------------------
function historyUi(state) {
  return (state.ui && state.ui.history) || {};
}

function setUiHistory(state, patch) {
  return {
    ...state,
    ui: { ...(state.ui || {}), history: { ...historyUi(state), ...patch } },
  };
}

// ---------------------------------------------------------------------------
// Date formatting: local date, "Mon Nov 30".
// ---------------------------------------------------------------------------
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function formatDate(ms) {
  const d = new Date(ms);
  return `${DAY_NAMES[d.getDay()]} ${MONTH_NAMES[d.getMonth()]} ${d.getDate()}`;
}

// ---------------------------------------------------------------------------
// Exercise lookups: a logged set's exerciseId may be a weighted lift
// (LIFTS) or a bodyweight core move (CORE); core's reps-vs-seconds unit
// comes from CORE_POOL (the set record itself doesn't carry a unit).
// ---------------------------------------------------------------------------
function exerciseName(exerciseId) {
  if (LIFTS[exerciseId]) return LIFTS[exerciseId].name;
  if (CORE[exerciseId]) return CORE[exerciseId].name;
  return exerciseId;
}

function coreUnit(exerciseId) {
  if (LIFTS[exerciseId]) {
    return LIFTS[exerciseId].unit === 'sec' ? 'seconds' : 'reps';
  }
  const entry = CORE_POOL.find((e) => e.exerciseId === exerciseId);
  return entry && 'seconds' in entry ? 'seconds' : 'reps';
}

// ---------------------------------------------------------------------------
// List mode
// ---------------------------------------------------------------------------
function sessionRowHtml(session) {
  const summary = summaryFromSession(session);
  const n = session.slotIndex + 1; // Slot's ordered number at the time can't
  // be reconstructed (tier/pairing may have changed since); slotIndex + 1
  // is the brief's documented fallback. F21: it trails the pairing, which
  // is what actually names a session -- flipping a tier renumbers the week
  // (F20), so the number alone can disagree with what Home calls the slot.
  const partialTag =
    summary.status === 'partial' ? h`<span class="muted hist-tag">partial</span>` : '';

  return h`<button type="button" class="hist-row" data-session="${session.id}">
    <div class="hist-row-top">
      <span class="hist-date muted">${formatDate(session.startedAt)}</span>
      <span class="hist-duration muted">${formatDuration(summary.durationMs)}</span>
    </div>
    <div class="hist-row-main">
      <span class="hist-pairing">${summary.pairingLabel}</span>
      ${raw(session.label ? '' : h`<span class="hist-workout">Workout ${String(n)}</span>`)}
    </div>
    <div class="hist-row-bottom muted">
      <span class="hist-sets">${String(summary.sets)} ${plural(summary.sets, 'set')}</span>
      ${raw(partialTag)}
    </div>
  </button>`;
}

function liftSlugsIn(sessions) {
  const seen = new Set();
  const slugs = [];
  for (const session of sessions) {
    for (const set of session.sets) {
      if (LIFTS[set.exerciseId] && LIFTS[set.exerciseId].step && !seen.has(set.exerciseId)) {
        seen.add(set.exerciseId);
        slugs.push(set.exerciseId);
      }
    }
  }
  return slugs;
}

const IMPORT_ERROR_MESSAGES = {
  'newer-version': 'This file was saved by a newer version of the app. Update the app, then import.',
  'not-json': 'That file is not a Gym Floor export.',
};

function importErrorHtml(code) {
  const message = IMPORT_ERROR_MESSAGES[code] || code;
  return h`<p class="accent hist-error">${message}</p>`;
}

function pendingImportHtml() {
  return h`<div class="hist-confirm">
    <p>Replace my data with this file?</p>
    <button type="button" class="btn-primary" data-import-confirm>Replace my data</button>
    <button type="button" class="hist-cancel" data-import-cancel>Keep mine</button>
  </div>`;
}

function exportTextHtml(text) {
  return h`<div class="hist-export-text">
    <textarea readonly class="hist-textarea">${text}</textarea>
    <button type="button" class="hist-action-btn" data-copy>Copy</button>
  </div>`;
}

function renderList(state) {
  const ui = historyUi(state);
  const sessions = state.sessions;

  const bodyHtml =
    sessions.length === 0
      ? h`<p class="muted">No sessions yet. Start one from This week.</p>`
      : raw(
          [...sessions]
            .reverse()
            .map(sessionRowHtml)
            .join('')
        );

  const slugs = liftSlugsIn(sessions);
  // No sessions means no trends: the label and its empty row used to render
  // anyway, so the empty state was a heading over nothing (finding 32).
  const liftsSection =
    slugs.length === 0
      ? ''
      : h`<div class="label">Lifts</div><div class="hist-lifts">${raw(
          slugs
            .map(
              (slug) =>
                h`<button type="button" class="hist-lift-btn" data-lift="${slug}">${exerciseName(slug)}</button>`
            )
            .join('')
        )}</div>`;

  const clearHtml = renderTwoTap({
    id: 'clear-history',
    label: 'Clear history',
    confirmLabel: 'Tap again to delete every session',
    armed: isArmed(state, 'clear-history'),
    tone: 'danger',
  });

  // The coach has the record of a coached client; files and erasing would
  // only put the phone out of step with it.
  if (state.coach) {
    return h`<div class="screen-history">
      <h1 class="home-head">History</h1>
      <div class="hist-list">${raw(bodyHtml)}</div>
      ${raw(liftsSection)}
    </div>`;
  }

  return h`<div class="screen-history">
    <h1 class="home-head">History</h1>
    <div class="hist-list">${raw(bodyHtml)}</div>
    ${raw(liftsSection)}
    <div class="hist-actions">
      <button type="button" class="hist-action-btn" data-export>Export JSON</button>
      <button type="button" class="hist-action-btn" data-import-pick>Import JSON</button>
      <input type="file" accept="application/json" data-import-file hidden />
    </div>
    ${raw(ui.importError ? importErrorHtml(ui.importError) : '')}
    ${raw(ui.pendingImport ? pendingImportHtml() : '')}
    ${raw(ui.exportText ? exportTextHtml(ui.exportText) : '')}
    ${raw(ui.exportNote ? h`<p class="muted hist-note">${ui.exportNote}</p>` : '')}
    <p class="muted hist-reset-note">Export first if you want a copy.</p>
    ${raw(clearHtml)}
  </div>`;
}

// ---------------------------------------------------------------------------
// Session detail mode
// ---------------------------------------------------------------------------
function statusTagHtml(status) {
  return status === 'partial'
    ? h`<span class="muted hist-tag">partial</span>`
    : h`<span class="hist-tag done">done</span>`;
}

// The sets actually logged for one exercise, oldest set first. Comes from
// `sets` grouped by exerciseId, since stored cards are slim and carry no
// rows; the skip entries are not sets.
function loggedSetsFor(session, exerciseId) {
  return (session.sets || [])
    .filter((s) => s.exerciseId === exerciseId && !s.skipped)
    .sort((a, b) => a.setIndex - b.setIndex);
}

function setChipsHtml(session, exerciseId) {
  const sets = loggedSetsFor(session, exerciseId);
  if (sets.length === 0) {
    return h`<span class="hist-chip muted">&mdash;</span>`;
  }

  return sets
    .map((s) => {
      if (typeof s.weight !== 'number') {
        const unit = coreUnit(exerciseId);
        const text = unit === 'seconds' ? `${s.reps} s` : `${s.reps} reps`;
        return h`<span class="hist-chip">${text}</span>`;
      }
      // F22: `130 × 5` where the session screen and PRODUCT.md both say
      // `130 lb × 5`.
      return h`<span class="hist-chip">${s.weight} lb × ${s.reps}</span>`;
    })
    .join('');
}

// F13: a skipped exercise used to read as a completed one -- `Plank /
// 45 s / 45 s / 45 s / skipped`, three sets that never happened with the
// state word trailing after them. A skipped group states its state in a
// tag, with the name muted, and carries no chips.
//
// The one exception is a card skipped *after* a set was logged on it:
// those sets happened, they are in the record and in the export, and
// History is the screen for looking back, so they still show.
function exerciseGroupHtml(session, card, exerciseId) {
  if (card.skipped) {
    const logged = loggedSetsFor(session, exerciseId);
    const chips = logged.length
      ? h`<div class="hist-chips">${raw(setChipsHtml(session, exerciseId))}</div>`
      : '';
    return h`<div class="hist-group skipped">
      <div class="hist-group-head">
        <div class="hist-group-name">${exerciseName(exerciseId)}</div>
        <span class="hist-tag muted">Skipped</span>
      </div>
      ${raw(chips)}
    </div>`;
  }

  return h`<div class="hist-group">
    <div class="hist-group-name">${exerciseName(exerciseId)}</div>
    <div class="hist-chips">${raw(setChipsHtml(session, exerciseId))}</div>
  </div>`;
}

function cardioLineHtml(session) {
  const cardio = session.cardio;
  if (!cardio || !cardio.minutes) return '';
  const machine = capitalize(cardio.machine);
  return h`<div class="hist-cardio muted">${machine} &middot; ${String(cardio.minutes)} min</div>`;
}

function renderDetail(state, sessionId) {
  const back = h`<div class="topbar"><button type="button" class="back-btn" data-back>&lsaquo; History</button></div>`;
  const session = state.sessions.find((s) => s.id === sessionId);

  if (!session) {
    return h`<div class="screen-history">
      ${raw(back)}
      <h1 class="home-head">Session not found</h1>
    </div>`;
  }

  const summary = summaryFromSession(session);
  // F23: cardio ran fifth of eight and was printed last, after the three
  // core exercises. The cards are already in the order they ran.
  const groupsHtml = session.cards
    .map((card) =>
      card.type === 'cardio'
        ? cardioLineHtml(session)
        : card.exerciseIds.map((id) => exerciseGroupHtml(session, card, id)).join('')
    )
    .join('');
  // A record written before the cardio card was stored (or one whose cards
  // are missing) still has its cardio to show.
  const strayCardio = session.cards.some((card) => card.type === 'cardio')
    ? ''
    : cardioLineHtml(session);

  return h`<div class="screen-history">
    ${raw(back)}
    <h1 class="home-head">${formatDate(session.startedAt)} &middot; ${summary.pairingLabel}</h1>
    ${raw(statusTagHtml(summary.status))}
    <div class="hist-groups">${raw(groupsHtml)}</div>
    ${raw(strayCardio)}
  </div>`;
}

// ---------------------------------------------------------------------------
// Lift trend mode
// ---------------------------------------------------------------------------
const SVG_W = 320;
const SVG_H = 120;
const SVG_PAD = 10;
const SVG_PAD_X = 6; // keeps the emphasized last-point circle inside the viewBox

function renderTrend(state, slug) {
  const back = h`<div class="topbar"><button type="button" class="back-btn" data-back>&lsaquo; History</button></div>`;
  const name = exerciseName(slug);
  const points = maxTrend(state, slug);

  if (points.length === 0) {
    return h`<div class="screen-history">
      ${raw(back)}
      <h1 class="home-head">${name}</h1>
      <p class="muted">No sessions logged for this lift yet.</p>
    </div>`;
  }

  if (points.length === 1) {
    return h`<div class="screen-history">
      ${raw(back)}
      <h1 class="home-head">${name}</h1>
      <p class="hist-single">${String(points[0].weight)} lb</p>
      <div class="muted">1 session &middot; a line appears after another session</div>
    </div>`;
  }

  const step = (LIFTS[slug] && LIFTS[slug].step) || 5;
  const weights = points.map((p) => p.weight);
  const minVal = Math.min(...weights);
  const maxVal = Math.max(...weights);
  const domainMin = minVal - step;
  const domainMax = maxVal + step;
  const domain = domainMax - domainMin || 1;

  const coords = points.map((p, i) => {
    const x =
      points.length === 1
        ? SVG_W / 2
        : SVG_PAD_X + (i / (points.length - 1)) * (SVG_W - SVG_PAD_X * 2);
    const t = (p.weight - domainMin) / domain;
    const y = SVG_H - SVG_PAD - t * (SVG_H - SVG_PAD * 2);
    return [x, y];
  });

  const polylinePoints = coords.map(([x, y]) => `${x},${y}`).join(' ');
  const circlesHtml = coords
    .map(([x, y], i) => {
      const isLast = i === coords.length - 1;
      const r = isLast ? 5 : 3;
      const cls = isLast ? 'hist-point last' : 'hist-point';
      return `<circle cx="${x}" cy="${y}" r="${r}" class="${cls}" />`;
    })
    .join('');

  return h`<div class="screen-history">
    ${raw(back)}
    <h1 class="home-head">${name}</h1>
    <svg class="hist-trend" viewBox="0 0 320 120">
      <polyline points="${raw(polylinePoints)}" fill="none" stroke="var(--accent)" stroke-width="2" />
      ${raw(circlesHtml)}
    </svg>
    <div class="hist-minmax muted">Min ${String(minVal)} &middot; Max ${String(maxVal)}</div>
    <div class="muted">${String(points.length)} sessions</div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Dispatch
// ---------------------------------------------------------------------------

/**
 * Renders the History screen: the session list (default), one session's
 * detail (`state.ui.history.session` set), or a lift's trend
 * (`state.ui.history.lift` set).
 *
 * @param {object} state
 * @param {object} [params] - unused; history's own sub-mode state lives in
 *   state.ui.history, not params (mirrors Edit week's sheet state).
 * @returns {string}
 */
export function renderHistory(state, params = {}) {
  const ui = historyUi(state);
  if (ui.session) {
    return renderDetail(state, ui.session);
  }
  if (ui.lift) {
    return renderTrend(state, ui.lift);
  }
  return renderList(state);
}

// ---------------------------------------------------------------------------
// Export plumbing. Exported so the app shell's recovery screen can offer
// the same Export JSON button without going through this screen.
// ---------------------------------------------------------------------------
function exportFile(text, filename) {
  if (typeof File === 'undefined') {
    return null;
  }
  try {
    return new File([text], filename, { type: 'application/json' });
  } catch {
    return null;
  }
}

/**
 * Hands `text` to the user as `filename`: the iOS share sheet where files
 * can be shared, else `onTextarea(text)` (a copyable textarea -- a
 * home-screen app has no download manager, so an anchor click is a silent
 * no-op there), else an anchor download.
 *
 * @param {string} text
 * @param {string} filename
 * @param {(text: string) => void} onTextarea
 * @returns {'share'|'textarea'|'download'} which route it took
 */
export function runExport(text, filename, onTextarea) {
  const file = exportFile(text, filename);
  const strategy = exportStrategy({
    canShareFiles: Boolean(
      file && navigator.canShare && navigator.canShare({ files: [file] })
    ),
    standalone: navigator.standalone === true,
    hasDownload: document.createElement('a').download !== undefined,
  });

  if (strategy === 'share') {
    navigator.share({ files: [file], title: 'Gym Floor export' }).catch(() => {});
    return strategy;
  }

  if (strategy === 'textarea') {
    onTextarea(text);
    return strategy;
  }

  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  // F28: the share sheet and the textarea both show something; the anchor
  // download was the one branch that changed nothing on screen. Returned
  // so the caller can say what happened.
  return strategy;
}

// ---------------------------------------------------------------------------
// Bind
// ---------------------------------------------------------------------------

/**
 * Wires the History screen: opening a session/lift or going back (all
 * state.ui.history, no navigation), export (download, or a textarea+Copy
 * fallback when `download` is unsupported), and import (file picker ->
 * parse -> one confirm before replacing state, or an inline error).
 *
 * @param {Element} root
 * @param {object} store
 * @param {object} nav
 */
export function bindHistory(root, store, nav) {
  on(root, '[data-session]', 'click', (evt, el) => {
    store.set((s) => setUiHistory(s, { session: el.dataset.session, lift: null }));
  });

  on(root, '[data-lift]', 'click', (evt, el) => {
    store.set((s) => setUiHistory(s, { lift: el.dataset.lift, session: null }));
  });

  on(root, '[data-back]', 'click', () => {
    store.set((s) => setUiHistory(s, { session: null, lift: null }));
  });

  on(root, '[data-export]', 'click', () => {
    const filename = exportFilename(new Date());
    const strategy = runExport(serialize(store.get()), filename, (text) => {
      store.set((s) => setUiHistory(s, { exportText: text, exportNote: null }));
    });
    if (strategy === 'download') {
      store.set((s) => setUiHistory(s, { exportNote: `Saved ${filename}`, exportText: null }));
    }
  });

  on(root, '[data-import-pick]', 'click', () => {
    root.querySelector('[data-import-file]').click();
  });

  on(root, '[data-import-file]', 'change', (evt, el) => {
    const file = el.files && el.files[0];
    if (!file) return;

    const handleText = (text) => {
      try {
        const imported = parseImport(text);
        store.set((s) => setUiHistory(s, { pendingImport: imported, importError: null }));
      } catch (err) {
        store.set((s) => setUiHistory(s, { importError: err.message, pendingImport: null }));
      }
    };

    if (typeof file.text === 'function') {
      file.text().then(handleText);
    } else {
      const reader = new FileReader();
      reader.onload = () => handleText(reader.result);
      reader.readAsText(file);
    }
    el.value = '';
  });

  on(root, '[data-import-confirm]', 'click', () => {
    const pendingImport = historyUi(store.get()).pendingImport;
    if (!pendingImport) return;
    store.set(() => ({ ...pendingImport, ui: {} }));
    nav.go('home');
  });

  on(root, '[data-import-cancel]', 'click', () => {
    store.set((s) => setUiHistory(s, { pendingImport: null }));
  });

  on(root, '[data-copy]', 'click', () => {
    const text = historyUi(store.get()).exportText;
    if (text && navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text);
    }
  });

  // Registered last -- see bindTwoTap's own doc comment.
  bindTwoTap(root, store, {
    'clear-history': (s) => clearHistory(s),
  });
}
