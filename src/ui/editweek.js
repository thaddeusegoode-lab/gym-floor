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
  const pairingLabel = item.pairing.groups.join(' + ');
  const isRec = item.tier === 'rec';
  const pillClass = isRec ? ' on accent' : '';
  const pillText = isRec ? 'Rec' : 'Extra';

  return h`<div class="ew-row" data-slot="${item.slotIndex}">
    <div class="ew-left">
      <span class="ew-num">${String(item.n)}</span>
      <span class="ew-pairing">${pairingLabel}</span>
    </div>
    <div class="ew-right">
      <span class="chevron" aria-hidden="true">&rsaquo;</span>
      <button type="button" class="pill${raw(pillClass)}" data-tier="${item.slotIndex}">${pillText}</button>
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

  const listHtml = h`<div class="screen-editweek">
    <h2 class="home-head">Edit week</h2>
    <div class="sub-line muted">${rows.length} workouts. The first four are recommended; the rest are extra.</div>
    <div class="week-list">
      <div class="label">RECOMMENDED</div>
      ${raw(recHtml)}
      <div class="label">EXTRA</div>
      ${raw(extraHtml)}
    </div>
    <div class="week-links"><span class="link" data-nav="home">Back to this week</span></div>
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
 * tile tap sets the pairing and closes the sheet, the shared sheet
 * backdrop closes with no change, and the muted link navigates home.
 *
 * @param {Element} root
 * @param {object} store
 * @param {object} nav
 */
export function bindEditWeek(root, store, nav) {
  function closeSheet() {
    store.set((s) => setUiEditweek(s, { sheet: null }));
  }

  bindSheet(root, { onClose: closeSheet });

  on(root, '[data-tier]', 'click', (evt, el) => {
    const slotIndex = Number(el.dataset.tier);
    store.set((s) => {
      const current = s.week.slots[slotIndex].tier;
      return setTier(s, slotIndex, current === 'rec' ? 'extra' : 'rec');
    });
  });

  on(root, '[data-slot]', 'click', (evt, el) => {
    if (evt.target.closest('[data-tier]')) return;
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

  on(root, '[data-nav]', 'click', (evt, el) => {
    nav.go(el.dataset.nav);
  });
}
