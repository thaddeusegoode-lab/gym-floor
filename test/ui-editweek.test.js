import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultState } from '../src/schema.js';
import { ensureWeek, setTier, setPairing } from '../src/week.js';
import { PAIRINGS } from '../src/program.js';
import { renderEditWeek } from '../src/ui/editweek.js';

// Anchored to Nov 27 2026 (week 2026-W48), matching the other ui-*.test.js
// files' convention. DEFAULT_WEEK is already ordered rec-then-extra, so
// slotIndex === n - 1 for every row of this particular default week.
function buildState() {
  let state = defaultState();
  state = ensureWeek(state, new Date(2026, 10, 27));
  return state;
}

function sliceBySlot(html, slotIndex) {
  const start = html.indexOf(`data-slot="${slotIndex}"`);
  assert.notEqual(start, -1, `expected a row for slot ${slotIndex}`);
  const next = html.indexOf('data-slot="', start + 1);
  return html.slice(start, next === -1 ? html.length : next);
}

// ---------------------------------------------------------------------------
// renderEditWeek: seven numbered rows, each with a Rec/Extra pill
// ---------------------------------------------------------------------------

test('renderEditWeek: seven rows numbered 1-7 with pairing names on one line and a Rec/Extra pill', () => {
  const html = renderEditWeek(buildState(), {});

  const expected = [
    [0, 1, 'Back + Biceps', 'Rec'],
    [1, 2, 'Quads + Calves', 'Rec'],
    [2, 3, 'Hamstrings + Glutes', 'Rec'],
    [3, 4, 'Chest + Triceps', 'Rec'],
    [4, 5, 'Shoulders + Triceps', 'Extra'],
    [5, 6, 'Chest + Back', 'Extra'],
    [6, 7, 'Quads + Shoulders', 'Extra'],
  ];

  for (const [slotIndex, n, pairingText, pillText] of expected) {
    const row = sliceBySlot(html, slotIndex);
    assert.ok(row.includes(`>${n}<`), `row ${slotIndex} should show number ${n}`);
    assert.ok(row.includes(pairingText), `row ${slotIndex} should show ${pairingText}`);
    assert.ok(row.includes(`data-tier="${slotIndex}"`), `row ${slotIndex} should have a tier pill`);
    assert.ok(row.includes(`>${pillText}<`), `row ${slotIndex} pill should read ${pillText}`);
  }

  assert.equal(html.split('class="ew-row"').length - 1, 7);
});

// ---------------------------------------------------------------------------
// renderEditWeek: sheet, driven by state.ui.editweek.sheet (not params)
// ---------------------------------------------------------------------------

test('renderEditWeek: with state.ui.editweek.sheet = 3, shows a sheet titled "Workout 4" with 15 tiles, no Rest tile, current pairing marked', () => {
  let state = buildState();
  state.ui = { editweek: { sheet: 3 } };

  const html = renderEditWeek(state, {});

  assert.ok(html.includes('Workout 4'));

  const pickCount = (html.match(/data-pick="/g) || []).length;
  assert.equal(pickCount, 15);
  assert.ok(!html.includes('>Rest<'), 'should not contain a Rest tile');

  // Slot 3's pairing is chest-triceps -- its tile should carry "current".
  const tileStart = html.indexOf('data-pick="chest-triceps"');
  assert.notEqual(tileStart, -1);
  const tileHtmlStart = html.lastIndexOf('<button', tileStart);
  const tileHtmlEnd = html.indexOf('</button>', tileStart);
  const tileHtml = html.slice(tileHtmlStart, tileHtmlEnd);
  assert.ok(tileHtml.includes('current'), 'expected the current pairing tile to carry "current"');
});

// ---------------------------------------------------------------------------
// renderEditWeek: reacts to setTier / setPairing
// ---------------------------------------------------------------------------

test('renderEditWeek: after setTier(state, 4, "rec"), five rows render before the EXTRA label', () => {
  let state = buildState();
  state = setTier(state, 4, 'rec');
  const html = renderEditWeek(state, {});

  const extraIndex = html.indexOf('EXTRA');
  assert.notEqual(extraIndex, -1);
  const before = html.slice(0, extraIndex);
  const rowCount = before.split('class="ew-row"').length - 1;
  assert.equal(rowCount, 5);
});

test('renderEditWeek: after setPairing(state, 6, "chest-shoulders"), row 7 shows "Chest + Shoulders"', () => {
  let state = buildState();
  state = setPairing(state, 6, 'chest-shoulders');
  const html = renderEditWeek(state, {});

  const row = sliceBySlot(html, 6);
  assert.ok(row.includes('Chest + Shoulders'));
});

// ---------------------------------------------------------------------------
// Escaping: a pairing name is spliced through `h`, not `raw`.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// The Week tab (bottom tab bar, app.js) replaces this link.
// ---------------------------------------------------------------------------

test('renderEditWeek: no "Back to this week" link', () => {
  const html = renderEditWeek(buildState(), {});
  assert.ok(!html.includes('Back to this week'));
  assert.ok(!html.includes('week-links'));
});

test('renderEditWeek: a pairing group name is HTML-escaped (goes through h, not raw)', () => {
  const state = buildState();
  const target = PAIRINGS.find((p) => p.id === state.week.slots[0].pairingId);
  const original = target.groups[0];
  target.groups[0] = 'A & <b>B</b>';

  try {
    const html = renderEditWeek(state, {});
    assert.ok(
      html.includes('A &amp; &lt;b&gt;B&lt;/b&gt;'),
      'expected the group name to be HTML-escaped'
    );
    assert.ok(!html.includes('<b>B</b>'), 'should not splice unescaped markup');
  } finally {
    target.groups[0] = original;
  }
});
