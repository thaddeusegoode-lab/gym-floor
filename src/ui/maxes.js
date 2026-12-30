// Maxes screen: the list of every lift's max, the max sheet (one-rep max
// or rep-max entry), and the "Redo setup" flow that walks every lift in
// the current week one at a time.

import { h, raw, on } from './dom.js';
import { LIFTS, PAIRINGS } from '../program.js';
import { orderedWeek } from '../week.js';
import { resolveMax, setMax, nudgeMax } from '../maxes.js';
import { PCT, roundStep, prescribe, epley } from '../percent.js';
import { recomputeRows } from '../session.js';
import { renderSheet, bindSheet } from './sheet.js';
import { figureImgHtml } from './figure.js';
import { loadText } from './text.js';
import { reseedSetupForSave } from '../setup.js';
import { renderTwoTap, isArmed, bindTwoTap } from './confirm.js';
import { resetMaxes } from '../reset.js';

// ---------------------------------------------------------------------------
// liftsInWeek: unique lift slugs across the seven slots' pairings, in
// orderedWeek order, first-seen order within each pairing's lift list.
// ---------------------------------------------------------------------------
export function liftsInWeek(state) {
  const rows = orderedWeek(state.week.slots);
  const seen = new Set();
  const slugs = [];
  for (const row of rows) {
    for (const lift of row.pairing.lifts) {
      if (!seen.has(lift.exerciseId)) {
        seen.add(lift.exerciseId);
        slugs.push(lift.exerciseId);
      }
    }
  }
  return slugs;
}

// ---------------------------------------------------------------------------
// prescriptionFor: { sets, reps } for a slug from the first pairing in the
// current week that contains it, falling back to the first pairing in the
// whole program that contains it.
// ---------------------------------------------------------------------------
function prescriptionFor(state, slug) {
  const rows = orderedWeek(state.week.slots);
  for (const row of rows) {
    const lift = row.pairing.lifts.find((l) => l.exerciseId === slug);
    if (lift) return { sets: lift.sets, reps: lift.reps };
  }
  for (const pairing of PAIRINGS) {
    const lift = pairing.lifts.find((l) => l.exerciseId === slug);
    if (lift) return { sets: lift.sets, reps: lift.reps };
  }
  return { sets: 0, reps: 5 };
}

function previewLine(state, slug, candidate) {
  const { sets, reps } = prescriptionFor(state, slug);
  const { step, min } = LIFTS[slug];
  const today = prescribe({ max: candidate, reps, step, adjust: 0, min });
  const load = loadText(LIFTS[slug], today);
  // Under the equipment minimum the load is a suggestion, not the percent.
  const pct = today.weight === null ? '' : ` (${Math.round(PCT[reps] * 100)}%)`;
  // `×` already means weight × reps on the set rows one tap away, so the
  // sheet spells its own multiplication out rather than reusing the glyph
  // for sets × reps.
  return `Today: ${sets} sets of ${reps} ${load}${pct}`;
}

// ---------------------------------------------------------------------------
// seedMaxesUi: the draft values a sheet/setup step opens with -- current
// resolved max, 5 reps, and a weight guessed at 87% of that max.
// ---------------------------------------------------------------------------
function seedMaxesUi(state, slug) {
  const { max } = resolveMax(state, slug);
  const step = LIFTS[slug].step;
  return { mode: 'one', value: max, reps: 5, weight: roundStep(max * 0.87, step) };
}

function closedMaxesUi() {
  return { sheet: null, setup: null, returnTo: null, mode: 'one', value: 0, reps: 5, weight: 0 };
}

// ---------------------------------------------------------------------------
// currentSlug: whichever lift the open sheet or the current setup step is
// editing, or null if neither is open.
// ---------------------------------------------------------------------------
function currentSlug(state) {
  const m = (state.ui && state.ui.maxes) || {};
  if (m.sheet) return m.sheet;
  if (m.setup !== null && m.setup !== undefined) {
    return liftsInWeek(state)[m.setup] || null;
  }
  return null;
}

function candidateMax(m, step) {
  return m.mode === 'one' ? m.value : epley(m.weight, m.reps, step);
}

// ---------------------------------------------------------------------------
// Shared controls markup: mode toggle + (one-rep OR rep-max) body. Used by
// both the max sheet and the redo-setup flow.
// ---------------------------------------------------------------------------
function modeToggleHtml(mode) {
  const oneActive = mode === 'one' ? ' active' : '';
  const repActive = mode === 'rep' ? ' active' : '';
  return h`<div class="mode-toggle">
    <button type="button" class="mode-seg${raw(oneActive)}" data-mode="one">One rep max</button>
    <button type="button" class="mode-seg${raw(repActive)}" data-mode="rep">Rep max</button>
  </div>`;
}

function oneRepHtml(value) {
  return h`<div class="onerep">
    <div class="onerep-row">
      <button type="button" class="round-btn" data-val="-1">&minus;</button>
      <span class="onerep-num">${value}</span>
      <button type="button" class="round-btn" data-val="1">+</button>
    </div>
    <div class="helper muted">Heaviest single rep you can do with good form.</div>
  </div>`;
}

function repMaxHtml(reps, weight, step) {
  const est = epley(weight, reps, step);
  return h`<div class="repmax">
    <div class="stepper-row">
      <span class="stepper-label">Reps</span>
      <div class="stepper">
        <button type="button" class="stepper-btn" data-reps="-1">&minus;</button>
        <span class="stepper-val">${reps}</span>
        <button type="button" class="stepper-btn" data-reps="1">+</button>
      </div>
    </div>
    <div class="stepper-row">
      <span class="stepper-label">Weight</span>
      <div class="stepper">
        <button type="button" class="stepper-btn" data-weight="-1">&minus;</button>
        <span class="stepper-val">${weight}</span>
        <button type="button" class="stepper-btn" data-weight="1">+</button>
      </div>
    </div>
    <div class="epley muted">&asymp; 1 rep max ${est} lb</div>
    <div class="helper muted">Pick a set you know you can do.</div>
  </div>`;
}

function controlsHtml(mode, value, reps, weight, step) {
  const body = mode === 'one' ? oneRepHtml(value) : repMaxHtml(reps, weight, step);
  return modeToggleHtml(mode) + body;
}

// ---------------------------------------------------------------------------
// List: grouped maxes, each row nudgeable or tappable to open the sheet.
// ---------------------------------------------------------------------------
const GROUP_ORDER = [
  'Chest',
  'Back',
  'Shoulders',
  'Quads',
  'Hamstrings',
  'Glutes',
  'Calves',
  'Biceps',
  'Triceps',
  'Core',
];

function orderedGroups() {
  const present = new Set(Object.values(LIFTS).map((l) => l.group));
  const known = GROUP_ORDER.filter((g) => present.has(g));
  const rest = [...present].filter((g) => !GROUP_ORDER.includes(g)).sort();
  return [...known, ...rest];
}

function maxRowHtml(state, slug) {
  const lift = LIFTS[slug];
  const { max, source } = resolveMax(state, slug);
  const tag =
    source === 'you'
      ? h`<span class="tag-you muted">set by you</span>`
      : h`<span class="tag-estimated muted">estimated &middot; tap to set</span>`;
  const adjust = (state.adjusts && state.adjusts[slug]) || 0;
  const earned = adjust > 0 ? h`<span class="earned-tag">+${adjust} earned</span>` : '';
  const unitSuffix = lift.perHand ? '/hand' : '';

  return h`<div class="max-row">
    <div class="max-row-left">
      <button type="button" class="name" data-open="${slug}">${lift.name}</button>
      ${raw(tag)}${raw(earned)}
    </div>
    <div class="max-row-right">
      <button type="button" class="round-btn" data-nudge="${slug}" data-dir="-1">&minus;</button>
      <span class="max-num">${max} lb${raw(unitSuffix)}</span>
      <button type="button" class="round-btn" data-nudge="${slug}" data-dir="1">+</button>
    </div>
  </div>`;
}

function renderList(state) {
  const groupsHtml = orderedGroups()
    .map((group) => {
      const slugs = Object.keys(LIFTS).filter((slug) => LIFTS[slug].group === group);
      const rowsHtml = slugs.map((slug) => maxRowHtml(state, slug)).join('');
      return h`<div class="group-label">${group.toUpperCase()}</div>${raw(rowsHtml)}`;
    })
    .join('');

  const resetHtml = renderTwoTap({
    id: 'reset-maxes',
    label: 'Reset to starting weights',
    confirmLabel: 'Tap again to clear every max',
    armed: isArmed(state, 'reset-maxes'),
    tone: 'danger',
  });

  return h`<div class="screen-maxes">
    <h1 class="home-head">Your maxes</h1>
    <div class="sub-line muted">Every weight in the app is a percentage of these. Change any one, any time.</div>
    <button type="button" class="quiet-btn" data-starting-weights>Starting weights</button>
    <button type="button" class="quiet-btn" data-setup>Fine-tune one by one</button>
    <div class="maxes-list">${raw(groupsHtml)}</div>
    ${raw(resetHtml)}
  </div>`;
}

// ---------------------------------------------------------------------------
// Max sheet.
// ---------------------------------------------------------------------------
function renderMaxSheet(state, maxesUi) {
  const slug = maxesUi.sheet;
  const lift = LIFTS[slug];
  const step = lift.step;
  const candidate = candidateMax(maxesUi, step);
  const preview = previewLine(state, slug, candidate);

  const body = h`${raw(controlsHtml(maxesUi.mode, maxesUi.value, maxesUi.reps, maxesUi.weight, step))}
    <div class="max-preview">${preview}</div>
    <button type="button" class="btn-primary" data-save>Save</button>
    <button type="button" class="link-block" data-cancel>Cancel</button>`;

  return renderSheet({ title: lift.name, body });
}

// ---------------------------------------------------------------------------
// Redo setup flow.
// ---------------------------------------------------------------------------
function renderSetup(state, maxesUi) {
  const slugs = liftsInWeek(state);
  const i = maxesUi.setup;

  if (i >= slugs.length) {
    return h`<div class="screen-maxes">
      <div class="setup-done">
        <h1 class="home-head">Done. Your weights are set.</h1>
        <button type="button" class="btn-primary" data-back>Back to maxes</button>
      </div>
    </div>`;
  }

  const slug = slugs[i];
  const lift = LIFTS[slug];
  const step = lift.step;
  const candidate = candidateMax(maxesUi, step);
  const preview = previewLine(state, slug, candidate);

  return h`<div class="screen-maxes">
    <div class="topbar"><button type="button" class="back-btn" data-setup-exit>&lsaquo; Maxes</button></div>
    <div class="setup-flow">
      <div class="progress-strip">Setup &middot; ${i + 1} of ${slugs.length}</div>
      <h1 class="ex-name">${lift.name}</h1>
      <div class="figure-wrap">${raw(figureImgHtml(lift.figure, lift.name))}</div>
      ${raw(controlsHtml(maxesUi.mode, maxesUi.value, maxesUi.reps, maxesUi.weight, step))}
      <div class="max-preview">${preview}</div>
      <div class="card-primary">
        <button type="button" class="btn-primary" data-next>Next</button>
        <button type="button" class="link-block" data-skip-est>Skip, estimate for me</button>
      </div>
    </div>
  </div>`;
}

/**
 * Renders the Maxes screen: the grouped list, plus (mutually exclusive)
 * either the max sheet overlaid on the list or the redo-setup flow in
 * place of it. Sheet/setup state lives in `state.ui.maxes`, not `params`.
 *
 * @param {object} state
 * @param {object} [params]
 * @returns {string}
 */
export function renderMaxes(state, params = {}) {
  const maxesUi = (state.ui && state.ui.maxes) || {};

  if (maxesUi.setup !== null && maxesUi.setup !== undefined) {
    return renderSetup(state, maxesUi);
  }

  const listHtml = renderList(state);
  if (maxesUi.sheet) {
    return listHtml + renderMaxSheet(state, maxesUi);
  }
  return listHtml;
}

// ---------------------------------------------------------------------------
// Pure helpers for the bind layer below -- kept separate from DOM wiring so
// they're easy to reason about.
// ---------------------------------------------------------------------------
function openSheet(state, slug, returnTo = null) {
  return {
    ...state,
    ui: {
      ...(state.ui || {}),
      maxes: { sheet: slug, setup: null, returnTo, ...seedMaxesUi(state, slug) },
    },
  };
}

function setUiMaxes(state, patch) {
  return { ...state, ui: { ...(state.ui || {}), maxes: { ...(state.ui && state.ui.maxes), ...patch } } };
}

/**
 * Saves whatever the open sheet / setup step is editing, then recomputes
 * the live session's unchecked rows for that lift.
 *
 * `recomputeRows` is a no-op without a live session, so this is
 * unconditional: the spec's "a mid-session change recomputes that
 * exercise's remaining unchecked rows immediately" holds however Maxes was
 * reached (Home -> Maxes, or a lift card's Adjust), not just when there is
 * a session to return to.
 *
 * Exported so tests exercise the handler's exact state transition.
 *
 * @param {object} state
 * @returns {object} new state
 */
export function saveCurrent(state) {
  const slug = currentSlug(state);
  const m = state.ui.maxes;
  const step = LIFTS[slug].step;
  const max = candidateMax(m, step);
  return recomputeRows(setMax(state, slug, max), slug);
}

/**
 * The list's -/+ nudge: move the max one step and recompute the live
 * session's unchecked rows for that lift. Exported for the same reason as
 * `saveCurrent`.
 *
 * @param {object} state
 * @param {string} slug
 * @param {number} dir - +1 or -1
 * @returns {object} new state
 */
export function nudgeAction(state, slug, dir) {
  return recomputeRows(nudgeMax(state, slug, dir), slug);
}

/**
 * Starts the redo-setup flow at its first step, seeded for the first lift
 * in the current week. Shared by the list's own "Fine-tune one by one"
 * button and the Starting weights screen's link of the same name.
 *
 * @param {object} state
 * @returns {object} new state
 */
export function startRedoSetup(state) {
  const first = liftsInWeek(state)[0];
  return {
    ...state,
    ui: { ...(state.ui || {}), maxes: { sheet: null, setup: 0, returnTo: null, ...seedMaxesUi(state, first) } },
  };
}

/**
 * Wires the Maxes screen: list open/nudge, the mode toggle and steppers
 * shared by the sheet and redo-setup, Save/Cancel, Redo setup, and the
 * redo-setup Next/Skip/Back controls.
 *
 * @param {Element} root
 * @param {object} store
 * @param {object} nav
 */
export function bindMaxes(root, store, nav) {
  const params = nav.current.params || {};
  if (params.slug) {
    // Clear the param *before* calling store.set: store.set notifies
    // synchronously, which re-renders and re-enters bindMaxes (via
    // app.js's store.subscribe(renderCurrent)) before this call resumes.
    // Clearing first means that reentrant call sees no slug left to
    // consume, so it just binds once; returning right after store.set
    // then skips binding a second time on top of the nested call's.
    nav.current.params = {};
    const state = store.get();
    const alreadyOpen = state.ui && state.ui.maxes && state.ui.maxes.sheet === params.slug;
    if (!alreadyOpen) {
      store.set((s) => openSheet(s, params.slug, params.returnTo || null));
      return;
    }
  }

  function closeAndMaybeReturn() {
    let returnTo = null;
    store.set((s) => {
      returnTo = s.ui && s.ui.maxes ? s.ui.maxes.returnTo : null;
      const next = setUiMaxes(s, closedMaxesUi());
      // Cancel keeps the draft unchanged; only Save updates it. When
      // returnTo === 'setup' and this is Cancel (not Save), keep the draft
      // as-is -- if the user edited the sheet and then cancelled, the draft
      // should stay where they left it.
      return next;
    });
    if (returnTo === 'session') {
      nav.go('session');
    } else if (returnTo === 'setup') {
      nav.go('setup');
    }
  }

  // F2: the sheet slides up and takes focus when it opens, not on every
  // stepper tap inside it -- which `bindSheet` tells apart by this id.
  const openMaxes = store.get().ui && store.get().ui.maxes;
  bindSheet(root, { onClose: closeAndMaybeReturn, sheetId: (openMaxes && openMaxes.sheet) || null });

  on(root, '[data-open]', 'click', (evt, el) => {
    store.set((s) => openSheet(s, el.dataset.open));
  });

  on(root, '[data-nudge]', 'click', (evt, el) => {
    const slug = el.dataset.nudge;
    const dir = Number(el.dataset.dir);
    store.set((s) => nudgeAction(s, slug, dir));
  });

  on(root, '[data-setup-exit]', 'click', () => {
    store.set((s) => setUiMaxes(s, { setup: null }));
  });

  on(root, '[data-starting-weights]', 'click', () => {
    nav.go('setup');
  });

  on(root, '[data-setup]', 'click', () => {
    store.set(startRedoSetup);
  });

  on(root, '[data-mode]', 'click', (evt, el) => {
    store.set((s) => setUiMaxes(s, { mode: el.dataset.mode }));
  });

  on(root, '[data-val]', 'click', (evt, el) => {
    const dir = Number(el.dataset.val);
    store.set((s) => {
      const slug = currentSlug(s);
      const { step } = LIFTS[slug];
      const next = Math.max(step, s.ui.maxes.value + dir * step);
      return setUiMaxes(s, { value: next });
    });
  });

  on(root, '[data-reps]', 'click', (evt, el) => {
    const dir = Number(el.dataset.reps);
    store.set((s) => setUiMaxes(s, { reps: Math.max(1, s.ui.maxes.reps + dir) }));
  });

  on(root, '[data-weight]', 'click', (evt, el) => {
    const dir = Number(el.dataset.weight);
    store.set((s) => {
      const slug = currentSlug(s);
      const { step } = LIFTS[slug];
      const next = Math.max(step, s.ui.maxes.weight + dir * step);
      return setUiMaxes(s, { weight: next });
    });
  });

  on(root, '[data-save]', 'click', () => {
    let returnTo = null;
    let slug = null;
    store.set((s) => {
      returnTo = s.ui.maxes.returnTo;
      slug = s.ui.maxes.sheet;
      const next = setUiMaxes(saveCurrent(s), closedMaxesUi());
      // When returnTo === 'setup', re-seed only the saved lift's value,
      // keeping the rest of the draft intact.
      return returnTo === 'setup' ? reseedSetupForSave(next, slug) : next;
    });
    if (returnTo === 'session') {
      nav.go('session');
    } else if (returnTo === 'setup') {
      nav.go('setup');
    }
  });

  on(root, '[data-cancel]', 'click', closeAndMaybeReturn);

  on(root, '[data-next]', 'click', () => {
    store.set((s) => {
      const saved = saveCurrent(s);
      const nextIndex = s.ui.maxes.setup + 1;
      const slugs = liftsInWeek(saved);
      const seed = nextIndex < slugs.length ? seedMaxesUi(saved, slugs[nextIndex]) : {};
      return setUiMaxes(saved, { sheet: null, setup: nextIndex, returnTo: null, ...seed });
    });
  });

  on(root, '[data-skip-est]', 'click', () => {
    store.set((s) => {
      const nextIndex = s.ui.maxes.setup + 1;
      const slugs = liftsInWeek(s);
      const seed = nextIndex < slugs.length ? seedMaxesUi(s, slugs[nextIndex]) : {};
      return setUiMaxes(s, { sheet: null, setup: nextIndex, returnTo: null, ...seed });
    });
  });

  on(root, '[data-back]', 'click', () => {
    store.set((s) => setUiMaxes(s, closedMaxesUi()));
  });

  // Registered last -- see bindTwoTap's own doc comment.
  bindTwoTap(root, store, {
    'reset-maxes': (s) => {
      const next = resetMaxes(s);
      nav.go('setup');
      return next;
    },
  });
}
