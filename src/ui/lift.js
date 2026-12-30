// Lift and superset cards -- the screen Henry looks at between sets. Core
// cards (bodyweight, no percent/max math) share this same renderer; cardio
// is Task 11's.

import { h, raw, on, announce } from './dom.js';
import { LIFTS, CORE } from '../program.js';
import { pairingFor, pairingLabel } from '../week.js';
import {
  activeLive,
  activeRow,
  checkRow,
  uncheckRow,
  nudgeRow,
  skipCard,
  cardDone,
  advance,
  lastSets,
  touch,
} from '../session.js';
import { remaining, format } from '../timer.js';
import { resolveMax } from '../maxes.js';
import { PCT } from '../percent.js';
import { renderFigure, renderHowTo } from './figure.js';
import { capitalize } from './text.js';
import { renderTwoTap, isArmed } from './confirm.js';
import { coachTag, coachLines, coachStepper, effortHtml, cantHtml } from './coach.js';
import { rate } from '../coach/plan.js';

const REST_MS = 90000;

// ---------------------------------------------------------------------------
// Exercise lookup, normalized across LIFTS (weighted) and CORE (bodyweight).
// ---------------------------------------------------------------------------
function exerciseInfo(slug) {
  const lift = LIFTS[slug];
  if (lift) {
    return { name: lift.name, group: lift.group, equipment: lift.equipment, figure: lift.figure };
  }
  const core = CORE[slug];
  return { name: core.name, group: 'Core', equipment: 'Bodyweight', figure: core.figure };
}

// ---------------------------------------------------------------------------
// Progress strip: "<Group A> + <Group B> · n of total", with " · Superset"
// or " · Core" appended for those card types. Exported so session.js's top
// bar can render it (it no longer lives inside the card itself).
// ---------------------------------------------------------------------------
export function progressStrip(state, card) {
  const live = activeLive(state);
  const cardIndex = live.cards.indexOf(card);
  const total = live.cards.length;
  const n = `${cardIndex + 1} of ${total}`;

  // F24: a core card used to read `Core · 6 of 8`, dropping the workout's
  // identity for the last four cards of every session -- a glance could
  // not tell you which workout you were in. The pairing leads, always.
  const pairing = pairingFor(live.pairingId);
  const groups = pairingLabel(pairing);
  const suffix =
    card.type === 'superset' ? ' · Superset' : card.type === 'core' ? ' · Core' : '';
  return `${groups} · ${n}${suffix}`;
}

function headerHtml(card) {
  if (card.type === 'superset') {
    const infoA = exerciseInfo(card.exerciseIds[0]);
    const infoB = exerciseInfo(card.exerciseIds[1]);
    const groups = Array.from(new Set([infoA.group, infoB.group])).join(' · ');
    const equip = Array.from(new Set([infoA.equipment, infoB.equipment]))
      .map(capitalize)
      .join(' + ');
    return h`<h1 class="card-name">${infoA.name}</h1><div class="card-sub">+ ${infoB.name}</div><div class="card-tag">${groups} · ${equip}</div>`;
  }
  const info = exerciseInfo(card.exerciseIds[0]);
  if (card.coached) {
    return h`<h1 class="card-name">${info.name}</h1><div class="card-tag">${coachTag(card.exerciseIds[0])}</div>`;
  }
  return h`<h1 class="card-name">${info.name}</h1><div class="card-tag">${info.group} · ${capitalize(info.equipment)}</div>`;
}

// ---------------------------------------------------------------------------
// Picks which exercise/row is "active" for figure, last-time, and percent
// purposes. Lift/core cards have one exercise, so this is just the active
// (first unchecked) row, or the first row once every row is checked.
// Superset cards alternate A/B rows; this follows whichever half the active
// row belongs to, and falls back to B (the last-added half) once the whole
// card is checked.
// ---------------------------------------------------------------------------
function activeExerciseAndRow(card) {
  const idx = activeRow(card);

  if (card.type !== 'superset') {
    const exerciseId = card.exerciseIds[0];
    const row = idx !== null ? card.rows[idx] : card.rows[0];
    return { exerciseId, row };
  }

  let exerciseId;
  if (idx !== null) {
    exerciseId = card.rows[idx].label.endsWith('A') ? card.exerciseIds[0] : card.exerciseIds[1];
  } else {
    exerciseId = card.exerciseIds[1];
  }
  const rowsForExercise = card.rows.filter((r) => r.exerciseId === exerciseId);
  const row = idx !== null ? card.rows[idx] : rowsForExercise[0];
  return { exerciseId, row };
}

function figureSection(card, state, activeExerciseId) {
  const paused = Boolean(state.ui && state.ui.paused);

  if (card.type === 'superset') {
    const infoA = exerciseInfo(card.exerciseIds[0]);
    const infoB = exerciseInfo(card.exerciseIds[1]);
    const active = activeExerciseId === card.exerciseIds[0] ? 'a' : 'b';
    const activeInfo = active === 'a' ? infoA : infoB;
    return renderFigure({
      figureId: activeInfo.figure,
      alt: activeInfo.name,
      pill: { a: infoA.name, b: infoB.name, active },
      paused,
    });
  }

  const info = exerciseInfo(card.exerciseIds[0]);
  return renderFigure({ figureId: info.figure, alt: info.name, pill: null, paused });
}

// ---------------------------------------------------------------------------
// Last-time line. Core rows have no weight; everything else does.
// ---------------------------------------------------------------------------
function lastTimeLine(state, exerciseId, unit) {
  const sets = lastSets(state, exerciseId);
  if (sets.length === 0) {
    return 'First time';
  }

  if (unit) {
    const suffix = unit === 'seconds' ? ' s' : ' reps';
    return `Last time ${sets.map((s) => `${s.reps}${suffix}`).join(' · ')}`;
  }

  const weights = sets.map((s) => s.weight);
  const allEqual = weights.every((w) => w === weights[0]);
  if (allEqual) {
    return `Last time ${weights[0]} × ${sets.map((s) => s.reps).join(' · ')}`;
  }
  return `Last time ${sets.map((s) => `${s.weight}×${s.reps}`).join(' · ')}`;
}

function percentLineHtml(state, exerciseId, row) {
  const pct = Math.round(PCT[row.prescribedReps] * 100);
  const { max, source } = resolveMax(state, exerciseId);
  // 1.3.0: an estimated max says so inline, since it was derived off the
  // bench/squat anchor rather than set by Henry -- a different fact from a
  // max he actually entered, and `Adjust` is exactly how to replace it.
  const line =
    source === 'estimated'
      ? h`<div class="pct-line">${row.weight} lb is ${pct}% of your estimated ${max} max · <button type="button" class="link" data-adjust="${exerciseId}">Adjust</button></div>`
      : h`<div class="pct-line">${row.weight} lb is ${pct}% of your ${max} lb max · <button type="button" class="link" data-adjust="${exerciseId}">Adjust</button></div>`;

  const adjust = (state.adjusts && state.adjusts[exerciseId]) || 0;
  const chip = adjust > 0 ? h`<span class="earned">+${adjust} lb earned</span>` : '';
  return line + chip;
}

// ---------------------------------------------------------------------------
// Set rows: label, weight/reps chip (tap to open the nudge stepper), 44px
// check button, and (once checked) a rest bar.
// ---------------------------------------------------------------------------
function chipText(row) {
  if (row.unit === 'seconds') return `${row.reps} s`;
  if (row.unit === 'reps') return `${row.reps} reps`;
  return `${row.weight} lb × ${row.reps}`;
}

// F17: four unlabelled glyphs (`-5 +5 - +`) with no accessible name at
// all. The names say which field each one moves, and by how much; a
// seconds row steps seconds, not reps.
function stepperHtml(row, rowIndex, coached) {
  if (coached) {
    return coachStepper(row, rowIndex, LIFTS[row.exerciseId].step);
  }
  const repsName = row.unit === 'seconds' ? 'Seconds' : 'Reps';
  const repButtons = h`<button type="button" class="step" data-step="${rowIndex}" data-field="reps" data-delta="-1" aria-label="${repsName} −1">−</button><button type="button" class="step" data-step="${rowIndex}" data-field="reps" data-delta="1" aria-label="${repsName} +1">+</button>`;

  if (row.weight === null) {
    return h`<div class="stepper">${raw(repButtons)}</div>`;
  }

  const step = LIFTS[row.exerciseId].step;
  const weightButtons = h`<button type="button" class="step" data-step="${rowIndex}" data-field="weight" data-delta="-1" aria-label="Weight −${step} lb">−${step}</button><button type="button" class="step" data-step="${rowIndex}" data-field="weight" data-delta="1" aria-label="Weight +${step} lb">+${step}</button>`;
  return h`<div class="stepper">${raw(weightButtons)}${raw(repButtons)}</div>`;
}

function restPercent(restMs, total = REST_MS) {
  return Math.round((restMs / total) * 100);
}

// `data-rest="<rowIndex>"` and `.rest-time` are the patch handles: the 1s
// tick rewrites this bar in place (see `patchRest`) rather than re-rendering
// the screen, which would restart the figure's WebP and snap the open
// `<details class="howto">` shut every second.
function restHtml(restMs, rowIndex, total) {
  return h`<div class="rest" data-rest="${rowIndex}" role="timer" aria-live="off" aria-label="Rest"><div class="rest-fill" style="width:${restPercent(restMs, total)}%"></div><span class="rest-time">${format(restMs)} rest</span></div>`;
}

/**
 * Updates every rendered rest bar in `root` in place: the `.rest-fill`
 * width percent and the `.rest-time` text for that row's remaining rest.
 * Touches nothing else -- no `innerHTML`, no re-bind -- so the figure keeps
 * looping and an open `How to do it` stays open while a rest counts down.
 *
 * Rows whose bar is not in the DOM (no rest, or already expired and
 * re-rendered away) are skipped.
 *
 * @param {Element} root
 * @param {object} card - the card currently rendered in `root`
 * @param {number} now - ms timestamp
 */
export function patchRest(root, card, now) {
  card.rows.forEach((row, rowIndex) => {
    const fill = root.querySelector(`[data-rest="${rowIndex}"] .rest-fill`);
    const label = root.querySelector(`[data-rest="${rowIndex}"] .rest-time`);
    if (!fill && !label) {
      return;
    }
    const ms = remaining(row.restEndsAt, now);
    if (fill) {
      fill.style.width = `${restPercent(ms, card.restMs)}%`;
    }
    if (label) {
      label.textContent = `${format(ms)} rest`;
    }
  });
}

// A row checked within the last 800ms gets the check-pop/row-flash
// animation classes; past that window (including a later re-render of the
// same row) it renders plain, so neither animation replays on every tap
// elsewhere on the screen.
const POP_WINDOW_MS = 800;

function recentlyChecked(row, now) {
  return Boolean(row.checked && row.checkedAt && now - row.checkedAt < POP_WINDOW_MS);
}

// F15: every row keeps its own `restEndsAt`, so two quick checks left two
// amber countdowns running with nothing marking the current one. Only the
// most recently checked row still resting shows its bar.
function restingRowIndex(card, now) {
  let best = null;
  card.rows.forEach((row, i) => {
    if (remaining(row.restEndsAt, now) <= 0) {
      return;
    }
    if (best === null || (row.checkedAt || 0) > (card.rows[best].checkedAt || 0)) {
      best = i;
    }
  });
  return best;
}

function rowHtml(card, row, rowIndex, now, state, cardIndex, restingIndex) {
  const justChecked = recentlyChecked(row, now);

  const classes = ['row'];
  if (row.checked) classes.push('checked');
  if (rowIndex === activeRow(card)) classes.push('active');
  if (justChecked) classes.push('flash');

  const checkClasses = justChecked ? 'check pop' : 'check';

  const label = card.type === 'superset' ? row.label : `Set ${row.label}`;

  const stepper = state.ui && state.ui.stepper;
  // Coached: the set about to be done always shows its -/+ controls, so
  // there is nothing to discover.
  const stepperOpen =
    Boolean(stepper && stepper.cardIndex === cardIndex && stepper.rowIndex === rowIndex) ||
    Boolean(card.coached && rowIndex === activeRow(card));

  if (stepperOpen) classes.push('stepper-open');

  const rowMs = rowIndex === restingIndex ? remaining(row.restEndsAt, now) : 0;

  // F3: the stepper is a child of the row it adjusts, not a sibling below
  // it. As a `flex: 0 0 100%` item it wraps onto a second line inside the
  // row's own box, directly under the chip that opened it.
  return h`<div class="${raw(classes.join(' '))}" data-row="${rowIndex}">
    <span class="set-label">${label}</span>
    <button type="button" class="chip" data-nudge="${rowIndex}">${chipText(row)}</button>
    <button type="button" class="${raw(checkClasses)}" data-check="${rowIndex}" aria-pressed="${row.checked ? 'true' : 'false'}" aria-label="${label} — ${chipText(row)}">${row.checked ? '✓' : ''}</button>
    ${raw(stepperOpen ? stepperHtml(row, rowIndex, card.coached) : '')}
  </div>${raw(rowMs > 0 ? restHtml(rowMs, rowIndex, card.restMs) : '')}`;
}

// ---------------------------------------------------------------------------
// F11: the primary never said which set it would log. On a lift or core
// card the rows are numbered, so it is `Done set 2 of 4`; on a superset
// the row carries the round and the half (`1A`), and the count is rounds,
// not rows -- `Done 2A of 3`. The last set still hands over to
// `Next exercise`, which is a different action.
// ---------------------------------------------------------------------------
function primaryLabelFor(card) {
  const idx = activeRow(card);
  if (idx === null) {
    return 'Next exercise';
  }
  const row = card.rows[idx];
  if (card.type === 'superset') {
    const rounds = new Set(card.rows.map((r) => r.label.replace(/\D/g, ''))).size;
    return `Done ${row.label} of ${rounds}`;
  }
  return `Done set ${row.label} of ${card.rows.length}`;
}

/**
 * Renders a lift, superset, or core card.
 *
 * @param {object} state
 * @param {object} card - one of the open session's cards
 * @param {object} opts
 * @param {number} opts.now - ms timestamp
 * @returns {string}
 */
export function renderLiftCard(state, card, { now }) {
  const cardIndex = activeLive(state).cards.indexOf(card);
  const header = headerHtml(card);

  const { exerciseId: activeExerciseId, row: activeExRow } = activeExerciseAndRow(card);
  const unit = card.rows[0] ? card.rows[0].unit : undefined;

  const figure = figureSection(card, state, activeExerciseId);
  const lastLine = lastTimeLine(state, activeExerciseId, unit);
  const pctSection = card.coached
    ? coachLines(state, card)
    : card.type === 'core'
      ? ''
      : percentLineHtml(state, activeExerciseId, activeExRow);
  const howto = renderHowTo(activeExerciseId, state.ui && state.ui.exercises);

  const restingIndex = restingRowIndex(card, now);
  const rowsHtml = card.rows
    .map((row, i) => rowHtml(card, row, i, now, state, cardIndex, restingIndex))
    .join('');
  const primaryLabel = primaryLabelFor(card);
  const restartHtml = renderTwoTap({
    id: 'restart-exercise',
    label: 'Restart exercise',
    confirmLabel: 'Tap again to restart',
    armed: isArmed(state, 'restart-exercise'),
  });

  const askEffort = card.coached && !card.skipped && !card.effort && activeRow(card) === null;
  const primaryHtml = askEffort
    ? effortHtml()
    : h`<button type="button" class="btn-primary" data-primary>${primaryLabel}</button>`;
  const linksHtml = card.coached
    ? askEffort
      ? ''
      : cantHtml()
    : h`<div class="quiet-links">
        <button type="button" class="link-block" data-skip>Skip exercise</button>
        <span class="dot" aria-hidden="true">&middot;</span>
        ${raw(restartHtml)}
      </div>`;

  // Coached: the set being done sits right under the animation, so its weight
  // and the button are on screen together; how-to follows the sets.
  if (card.coached) {
    const last = lastSets(state, activeExerciseId).length ? h`<div class="card-last">${lastLine}</div>` : '';
    // More words, smaller picture: the set being done stays on screen.
    const words = (card.cue || '').length + (card.find && !card.rows.some((r) => r.checked) ? 90 : 0);
    return h`<div class="lift-card coached${words > 70 ? ' wordy' : ''}">
      ${raw(header)}
      ${raw(figure)}
      ${raw(last)}
      ${raw(pctSection)}
      <div class="sets-area">${raw(rowsHtml)}</div>
      ${raw(howto)}
      <div class="card-primary">
        ${raw(primaryHtml)}
        ${raw(linksHtml)}
      </div>
    </div>`;
  }

  return h`<div class="lift-card">
    ${raw(header)}
    ${raw(figure)}
    <div class="card-last">${lastLine}</div>
    ${raw(pctSection)}
    ${raw(howto)}
    <div class="sets-area">${raw(rowsHtml)}</div>
    <div class="card-primary">
      ${raw(primaryHtml)}
      ${raw(linksHtml)}
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------
// bind: wires up a rendered lift/superset/core card. Operates on whichever
// card is current (the open session's cardIndex) -- this screen only shows
// that one card.
//
// Coming back to a backgrounded app is app.js's single visibilitychange
// listener (it also re-runs ensureWeek/reconcileLive); the rest-bar tick
// below only has to cover the app staying open.
// ---------------------------------------------------------------------------

function act(store, updater) {
  store.set((s) => touch(updater(s), Date.now()));
}

function currentCardIndex(store) {
  return activeLive(store.get()).cardIndex;
}

// ---------------------------------------------------------------------------
// Pure state transitions for the three actions that can leave the open −/+
// stepper pointing at a row that is no longer the active one (checking a
// row via the check button or the primary button, advancing past a done
// card, and skipping). Each closes `ui.stepper` on its way out so a stale
// stepper never survives under a card that just changed. Exported so these
// can be exercised directly in tests without a DOM.
// ---------------------------------------------------------------------------
function closeStepper(state) {
  return { ...state, ui: { ...(state.ui || {}), stepper: null } };
}

export function checkAction(state, rowIndex, now) {
  const live = activeLive(state);
  const cardIndex = live.cardIndex;
  const card = live.cards[cardIndex];
  const row = card.rows[rowIndex];
  // F25: a fast double tap silently un-logged the set. Un-checking is a
  // real action, but not within the 800ms the row is still flashing the
  // check that just landed.
  if (recentlyChecked(row, now)) {
    return state;
  }
  const next = row.checked
    ? uncheckRow(state, cardIndex, rowIndex)
    : checkRow(state, cardIndex, rowIndex, now);
  return closeStepper(next);
}

export function primaryAction(state, now) {
  const live = activeLive(state);
  const cardIndex = live.cardIndex;
  const card = live.cards[cardIndex];
  if (activeRow(card) !== null) {
    return closeStepper(checkRow(state, cardIndex, activeRow(card), now));
  }
  if (cardDone(card)) {
    return closeStepper(advance(state));
  }
  return closeStepper(state);
}

export function skipAction(state, now, reason = null) {
  return closeStepper(advance(skipCard(state, activeLive(state).cardIndex, now, reason)));
}

/**
 * Scrolls the row whose stepper has just opened into view, by the smallest
 * amount that works (`block: 'nearest'`, which respects the row's
 * `scroll-margin-bottom` and so clears the sticky primary band).
 *
 * F3: the stepper used to render ~100px below the fold on a 812px screen
 * with the page not moving, so tapping a chip looked like nothing had
 * happened. Returns whether a row was found to scroll -- closing the
 * stepper scrolls nothing.
 *
 * @param {Element} root
 * @param {number} rowIndex
 * @returns {boolean}
 */
export function revealStepperRow(root, rowIndex) {
  const row =
    root && root.querySelector
      ? root.querySelector(`.row.stepper-open[data-row="${rowIndex}"]`)
      : null;
  if (!row || typeof row.scrollIntoView !== 'function') {
    return false;
  }
  row.scrollIntoView({ block: 'nearest' });
  return true;
}

/**
 * Wires up a rendered lift/superset/core card: check toggling, the weight/
 * reps stepper, Done set / Next exercise / Skip exercise, Adjust, the
 * figure pause toggle, and the rest-bar tick/vibrate/visibility-resume
 * timer.
 *
 * @param {Element} root
 * @param {object} store
 * @param {object} nav
 */
export function bindLiftCard(root, store, nav) {
  on(root, '[data-check]', 'click', (evt, el) => {
    const rowIndex = Number(el.dataset.check);
    act(store, (s) => checkAction(s, rowIndex, Date.now()));
  });

  on(root, '[data-nudge]', 'click', (evt, el) => {
    const rowIndex = Number(el.dataset.nudge);
    act(store, (s) => {
      const cardIndex = activeLive(s).cardIndex;
      const stepper = s.ui && s.ui.stepper;
      const isOpen = stepper && stepper.cardIndex === cardIndex && stepper.rowIndex === rowIndex;
      return { ...s, ui: { ...(s.ui || {}), stepper: isOpen ? null : { cardIndex, rowIndex } } };
    });
    // `store.set` notifies synchronously, so the row above has already been
    // re-rendered: this reads the fresh one out of `root` (the element
    // itself survives the innerHTML swap) rather than the stale `el`.
    revealStepperRow(root, rowIndex);
  });

  on(root, '[data-step]', 'click', (evt, el) => {
    const rowIndex = Number(el.dataset.step);
    const field = el.dataset.field;
    const delta = Number(el.dataset.delta);
    act(store, (s) => nudgeRow(s, activeLive(s).cardIndex, rowIndex, field, delta));
  });

  on(root, '[data-primary]', 'click', () => {
    act(store, (s) => primaryAction(s, Date.now()));
  });

  on(root, '[data-skip]', 'click', () => {
    act(store, (s) => skipAction(s, Date.now()));
  });

  on(root, '[data-effort]', 'click', (evt, el) => {
    act(store, (s) => rate(s, el.dataset.effort));
  });

  on(root, '[data-cant]', 'click', (evt, el) => {
    act(store, (s) => skipAction(s, Date.now(), el.dataset.cant));
  });

  on(root, '[data-adjust]', 'click', (evt, el) => {
    nav.go('maxes', { slug: el.dataset.adjust, returnTo: 'session' });
  });

  on(root, '.figure', 'click', () => {
    act(store, (s) => ({ ...s, ui: { ...(s.ui || {}), paused: !(s.ui && s.ui.paused) } }));
  });

  if (root.__tick) {
    clearInterval(root.__tick);
    root.__tick = null;
  }

  const card = activeLive(store.get()).cards[currentCardIndex(store)];
  const hasRest = card.rows.some((r) => r.restEndsAt > Date.now());
  if (hasRest) {
    root.__lastRemaining = card.rows.map((r) => remaining(r.restEndsAt, Date.now()));
    root.__tick = setInterval(() => {
      const now = Date.now();
      const liveCard = activeLive(store.get()).cards[currentCardIndex(store)];
      const current = liveCard.rows.map((r) => remaining(r.restEndsAt, now));
      const previous = root.__lastRemaining;
      root.__lastRemaining = current;

      // Normal second: patch the bar in place. A whole-screen re-render
      // here would restart the figure's WebP, snap `How to do it` shut,
      // and drop any tap that landed during the innerHTML swap.
      patchRest(root, liveCard, now);

      const crossed = previous
        ? current.some((ms, i) => previous[i] > 0 && ms === 0)
        : false;
      if (crossed) {
        if (navigator.vibrate) {
          navigator.vibrate(200);
        }
        // The only other end-of-rest signal is a 200ms buzz.
        announce('Rest over');
        // Only a rest reaching zero changes the markup (the bar goes
        // away), so only that re-renders -- and re-binding stops this
        // interval if no rest is left.
        store.set((s) => s);
      }
    }, 1000);
  }
}
