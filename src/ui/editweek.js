// Edit week screen: the seven slots of the current week, each re-tierable
// (Rec/Extra pill) and re-pairable (tap the row to open a 15-tile picker
// sheet, shared with Maxes via sheet.js). A slot that is already done this
// week can still be re-paired or re-tiered -- its doneSessionId stays put
// and History keeps the record, so there is no special handling for it
// here.

import { h, raw, on } from './dom.js';
import { PAIRING_IDS, PAIRINGS } from '../program.js';
import { orderedWeek, setTier, setPairing } from '../week.js';
import { renderSheet, bindSheet } from './sheet.js';
import { renderTwoTap, isArmed, bindTwoTap } from './confirm.js';
import { resetWeekLayout } from '../reset.js';

// ---------------------------------------------------------------------------
// editweekUi: transient sheet state lives in state.ui.editweek, not params
// (mirrors Maxes' state.ui.maxes -- see maxes.js). `sheet` is a slotIndex,
// which can legitimately be 0, so callers must check for null/undefined
// rather than falsiness.
// ---------------------------------------------------------------------------
function editweekUi(state) {
  return (state.ui && state.ui.editweek) || {};
}

function setUiEditweek(state, patch) {
  return {
    ...state,
    ui: { ...(state.ui || {}), editweek: { ...editweekUi(state), ...patch } },
  };
}

function ewRowHtml(item) {
  const isRec = item.tier === 'rec';
  const pillClass = isRec ? ' on' : '';
  const pillText = isRec ? 'Rec' : 'Extra';
  const words = item.pairing.groups.map((group) => h`<span class="word">${group}</span>`).join('');
  const groups = item.pairing.groups.join(' and ');
  const tierWord = isRec ? 'recommended' : 'extra';

  // The row's own action -- open the pairing picker -- is a real button
  // (finding 9), and it takes the row's slack so most of the row is the
  // target. The tier pill is its sibling, not its child: a button inside a
  // button is not markup. The chevron sits past the pill at the row's right
  // edge (finding 33); left of the pill it pointed at the wrong control.
  //
  // F27: it was an inert <span> out there, so the one glyph that says the
  // row opens something did nothing when tapped. It is a control on the
  // same slot now, and stays out of the accessibility tree -- `.ew-open`
  // already names the action.
  return h`<div class="ew-row">
    <button type="button" class="ew-open" data-slot="${item.slotIndex}" aria-label="Workout ${item.n}, ${groups}. Change the pairing.">
      <span class="workout-num">${String(item.n)}</span>
      <span class="ew-pairing">${raw(words)}</span>
    </button>
    <div class="ew-right">
      <button type="button" class="pill${raw(pillClass)}" data-tier="${item.slotIndex}" aria-label="Workout ${item.n} is ${tierWord}. Tap to switch.">${pillText}</button>
      <button type="button" class="chevron" data-slot="${item.slotIndex}" aria-hidden="true" tabindex="-1">&rsaquo;</button>
    </div>
  </div>`;
}

function tileHtml(pairing, currentPairingId) {
  const isCurrent = pairing.id === currentPairingId;
  return h`<button type="button" class="tile${raw(isCurrent ? ' current' : '')}" data-pick="${pairing.id}">
    <span class="word">${pairing.groups[0]}</span>
    <span class="word">${pairing.groups[1]}</span>
  </button>`;
}

function renderEwSheet(state, slotIndex) {
  const rows = orderedWeek(state.week.slots);
  const row = rows.find((r) => r.slotIndex === slotIndex);
  const currentPairingId = state.week.slots[slotIndex].pairingId;

  const tilesHtml = PAIRING_IDS.map((id) => {
    const pairing = PAIRINGS.find((p) => p.id === id);
    return tileHtml(pairing, currentPairingId);
  }).join('');

  const body = h`<div class="ew-grid">${raw(tilesHtml)}</div>`;

  return renderSheet({ title: `Workout ${row.n}`, body });
}

/**
 * Renders the Edit week screen: every slot of the current week, in
 * orderedWeek order (recommended first, then extra), each tap-to-retier
 * and tap-to-reopen-sheet; plus, if state.ui.editweek.sheet names a
 * slotIndex, the pairing-picker sheet for that slot overlaid on top.
 *
 * @param {object} state
 * @param {object} [params] - unused; sheet state lives in state.ui, not here
 * @returns {string}
 */
export function renderEditWeek(state, params = {}) {
  const rows = orderedWeek(state.week.slots);
  const recRows = rows.filter((row) => row.tier === 'rec');
  const extraRows = rows.filter((row) => row.tier !== 'rec');

  const recHtml = recRows.map(ewRowHtml).join('');
  const extraHtml = extraRows.map(ewRowHtml).join('');
  const resetHtml = renderTwoTap({
    id: 'reset-week-layout',
    label: 'Reset to default week',
    confirmLabel: 'Tap again to reset the layout',
    armed: isArmed(state, 'reset-week-layout'),
  });

  const listHtml = h`<div class="screen-editweek">
    <h1 class="home-head">Edit week</h1>
    <div class="sub-line muted">${rows.length} workouts. The first four are recommended; the rest are extra.</div>
    <div class="week-list">
      <div class="label label--tight">RECOMMENDED</div>
      ${raw(recHtml)}
      <div class="label">EXTRA</div>
      ${raw(extraHtml)}
    </div>
    ${raw(resetHtml)}
  </div>`;

  const ui = editweekUi(state);
  if (ui.sheet !== null && ui.sheet !== undefined) {
    return listHtml + renderEwSheet(state, ui.sheet);
  }
  return listHtml;
}

/**
 * Wires the Edit week screen: the tier pill flips rec/extra, tapping
 * anywhere else on a row opens the pairing-picker sheet for that slot, a
 * tile tap sets the pairing and closes the sheet, and the shared sheet
 * backdrop closes with no change. The "Back to this week" link used to
 * navigate home from here -- the Week tab (tabs.js, bound by app.js)
 * replaces it.
 *
 * @param {Element} root
 * @param {object} store
 * @param {object} nav
 */
export function bindEditWeek(root, store, nav) {
  function closeSheet() {
    store.set((s) => setUiEditweek(s, { sheet: null }));
  }

  // F2's rule applies to the week picker too: the slide and the focus move
  // belong to opening it, not to re-rendering it with a tile tapped.
  const openSlot = editweekUi(store.get()).sheet;
  bindSheet(root, {
    onClose: closeSheet,
    sheetId: openSlot === null || openSlot === undefined ? null : `slot-${openSlot}`,
  });

  on(root, '[data-tier]', 'click', (evt, el) => {
    const slotIndex = Number(el.dataset.tier);
    store.set((s) => {
      const current = s.week.slots[slotIndex].tier;
      return setTier(s, slotIndex, current === 'rec' ? 'extra' : 'rec');
    });
  });

  // The tier pill is no longer inside the row's own control, so this no
  // longer has to tell the two taps apart.
  on(root, '[data-slot]', 'click', (evt, el) => {
    const slotIndex = Number(el.dataset.slot);
    store.set((s) => setUiEditweek(s, { sheet: slotIndex }));
  });

  on(root, '[data-pick]', 'click', (evt, el) => {
    const pairingId = el.dataset.pick;
    store.set((s) => {
      const slotIndex = editweekUi(s).sheet;
      if (slotIndex === null || slotIndex === undefined) return s;
      return setUiEditweek(setPairing(s, slotIndex, pairingId), { sheet: null });
    });
  });

  // Registered last -- see bindTwoTap's own doc comment.
  bindTwoTap(root, store, {
    'reset-week-layout': (s) => resetWeekLayout(s),
  });
}
