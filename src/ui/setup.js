// Starting weights screen: three numbers (body weight, bench max, squat
// max), three presets, and a preview -- the fix for "Redo setup" walking
// every lift one at a time when only the two anchors actually matter
// (everything else cascades, see src/maxes.js's estimateFor).

import { h, raw, on } from './dom.js';
import { resolveMax } from '../maxes.js';
import { startRedoSetup } from './maxes.js';
import { templateMaxes, applyStartingWeights, skipSetup, previewFor } from '../setup.js';

const BENCH = 'barbell-bench-press';
const SQUAT = 'barbell-back-squat';

const LEVELS = [
  { level: 'beginner', label: 'Beginner' },
  { level: 'intermediate', label: 'Intermediate' },
  { level: 'advanced', label: 'Advanced' },
];

const STEP = 5;
const FLOORS = { bodyWeight: 80, bench: 45, squat: 45 };

// ---------------------------------------------------------------------------
// Draft values: current body weight and resolved bench/squat maxes, no
// preset selected. The screen reads `state.ui.setup` when it exists and
// falls back to this seed otherwise, so arriving at the screen (or
// returning to it after the max sheet changed an anchor -- see maxes.js's
// returnTo: 'setup' handling) always shows real numbers with no separate
// "seed on open" step to forget.
// ---------------------------------------------------------------------------
function seedSetupUi(state) {
  return {
    bodyWeight: state.bodyWeight,
    bench: resolveMax(state, BENCH).max,
    squat: resolveMax(state, SQUAT).max,
    level: null,
  };
}

function getSetupUi(state) {
  return (state.ui && state.ui.setup) || seedSetupUi(state);
}

function setSetupUi(state, patch) {
  return { ...state, ui: { ...(state.ui || {}), setup: { ...getSetupUi(state), ...patch } } };
}

function levelChipsHtml(selectedLevel) {
  const chips = LEVELS.map(({ level, label }) => {
    const onClass = selectedLevel === level ? ' on' : '';
    return h`<button type="button" class="chip${raw(onClass)}" data-level="${level}">${label}</button>`;
  }).join('');
  return h`<div class="level-chips">${raw(chips)}</div>`;
}

function stepperRowHtml(label, value, field) {
  return h`<div class="stepper-row">
    <span class="stepper-label">${label}</span>
    <div class="stepper">
      <button type="button" class="stepper-btn" data-setup-step="${field}" data-delta="-1" aria-label="${label} −${STEP} lb">&minus;</button>
      <span class="stepper-val">${value}</span>
      <button type="button" class="stepper-btn" data-setup-step="${field}" data-delta="1" aria-label="${label} +${STEP} lb">+</button>
    </div>
  </div>`;
}

function repMaxLinkHtml(slug) {
  return h`<button type="button" class="link-row" data-repmax="${slug}">I only know a rep max</button>`;
}

function previewHtml(state, setupUi) {
  const { benchSet, squatSet, derivedCount } = previewFor(state, { bench: setupUi.bench, squat: setupUi.squat });
  const otherLift = derivedCount === 1 ? 'lift' : 'lifts';

  return h`<div class="max-preview setup-preview">
    <div>Bench day &middot; ${benchSet.sets} &times; ${benchSet.reps} at ${benchSet.weight} lb</div>
    <div>Squat day &middot; ${squatSet.sets} &times; ${squatSet.reps} at ${squatSet.weight} lb</div>
    <div class="muted">${derivedCount} other ${raw(otherLift)} estimated from these</div>
  </div>`;
}

function topbarHtml(state) {
  if (!state.setupDone) {
    return '';
  }
  return h`<div class="topbar"><button type="button" class="back-btn" data-setup-back>&lsaquo; Maxes</button></div>`;
}

/**
 * Renders the Starting weights screen.
 *
 * @param {object} state
 * @returns {string}
 */
export function renderSetup(state) {
  const setupUi = getSetupUi(state);

  return h`<div class="screen-setup">
    ${raw(topbarHtml(state))}
    <h1 class="home-head">Starting weights</h1>
    <div class="sub-line muted">Three numbers set every weight in the app. Change any single lift later from Maxes or from the lift itself.</div>

    <div class="label label--tight">Presets</div>
    ${raw(levelChipsHtml(setupUi.level))}

    ${raw(stepperRowHtml('Body weight', setupUi.bodyWeight, 'bodyWeight'))}
    ${raw(stepperRowHtml('Bench max', setupUi.bench, 'bench'))}
    ${raw(repMaxLinkHtml(BENCH))}
    ${raw(stepperRowHtml('Squat max', setupUi.squat, 'squat'))}
    ${raw(repMaxLinkHtml(SQUAT))}

    ${raw(previewHtml(state, setupUi))}

    <div class="card-primary">
      <button type="button" class="btn-primary" data-set-weights>Set my weights</button>
    </div>
    <button type="button" class="link-block" data-finetune>Fine-tune one by one</button>
    <button type="button" class="link-block" data-skip-setup>Skip for now</button>
  </div>`;
}

/**
 * Wires the Starting weights screen: preset chips, the three steppers (any
 * bench/squat edit clears the preset selection), the two "I only know a rep
 * max" links into the existing max sheet, and the primary/quiet actions.
 *
 * @param {Element} root
 * @param {object} store
 * @param {object} nav
 */
export function bindSetup(root, store, nav) {
  on(root, '[data-level]', 'click', (evt, el) => {
    const level = el.dataset.level;
    store.set((s) => {
      const ui = getSetupUi(s);
      const { bench, squat } = templateMaxes(ui.bodyWeight, level);
      return setSetupUi(s, { bench, squat, level });
    });
  });

  on(root, '[data-setup-step]', 'click', (evt, el) => {
    const field = el.dataset.setupStep;
    const delta = Number(el.dataset.delta) * STEP;
    const floor = FLOORS[field];
    store.set((s) => {
      const ui = getSetupUi(s);
      const next = Math.max(floor, ui[field] + delta);
      const patch = { [field]: next };
      // Editing bench or squat by hand is a deliberate override -- it no
      // longer matches whichever preset filled it in.
      if (field === 'bench' || field === 'squat') {
        patch.level = null;
      }
      return setSetupUi(s, patch);
    });
  });

  on(root, '[data-repmax]', 'click', (evt, el) => {
    nav.go('maxes', { slug: el.dataset.repmax, returnTo: 'setup' });
  });

  on(root, '[data-set-weights]', 'click', () => {
    store.set((s) => {
      const ui = getSetupUi(s);
      return applyStartingWeights(s, { bodyWeight: ui.bodyWeight, bench: ui.bench, squat: ui.squat });
    });
    nav.go('home');
  });

  on(root, '[data-finetune]', 'click', () => {
    store.set(startRedoSetup);
    nav.go('maxes');
  });

  on(root, '[data-skip-setup]', 'click', () => {
    store.set(skipSetup);
    nav.go('home');
  });

  on(root, '[data-setup-back]', 'click', () => {
    nav.go('maxes');
  });
}
