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

// One `.ew-row`, by the slot it carries. Sliced on the row container
// rather than on `data-slot`, since a row has two controls on its slot
// (the open button and the chevron -- F27).
function sliceBySlot(html, slotIndex) {
  const start = html.indexOf(`data-slot="${slotIndex}"`);
  assert.notEqual(start, -1, `expected a row for slot ${slotIndex}`);
  const rowStart = html.lastIndexOf('<div class="ew-row">', start);
  const next = html.indexOf('<div class="ew-row">', start);
  return html.slice(rowStart === -1 ? start : rowStart, next === -1 ? html.length : next);
}

// ---------------------------------------------------------------------------
// renderEditWeek: seven numbered rows, each with a Rec/Extra pill
// ---------------------------------------------------------------------------

test('renderEditWeek: seven rows numbered 1-7 with stacked pairing words and a Rec/Extra pill', () => {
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
    // Finding 34: the two groups are stacked .word spans here, exactly as
    // they are on Home -- one datum, one shape.
    for (const word of pairingText.split(' + ')) {
      assert.ok(
        row.includes(`<span class="word">${word}</span>`),
        `row ${slotIndex} should stack the word ${word}`
      );
    }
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
  assert.ok(row.includes('<span class="word">Chest</span>'));
  assert.ok(row.includes('<span class="word">Shoulders</span>'));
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

// ---------------------------------------------------------------------------
// Findings 9 + 33: the row's own action is a real button, and the chevron
// sits past the pill at the row's right edge -- to the left of it, it
// pointed at the Rec/Extra pill rather than at the row's own disclosure.
// ---------------------------------------------------------------------------

test('renderEditWeek: the row opens through a button, with the pill as its sibling', () => {
  const html = renderEditWeek(buildState(), {});
  const opens = html.match(/<button type="button" class="ew-open" data-slot="\d+"[^>]*>/g) || [];
  assert.equal(opens.length, 7);
  for (const open of opens) {
    assert.match(open, /aria-label="Workout \d+, [^"]+\. Change the pairing\."/);
  }
  // A button inside a button is not markup: the pill must not be nested in
  // the row's own control.
  let from = 0;
  for (;;) {
    const openAt = html.indexOf('class="ew-open"', from);
    if (openAt === -1) break;
    const closeAt = html.indexOf('</button>', openAt);
    assert.notEqual(closeAt, -1);
    assert.ok(
      !html.slice(openAt, closeAt).includes('data-tier='),
      'the tier pill must not be nested inside the row button'
    );
    from = closeAt;
  }
});

test('renderEditWeek: the chevron comes after the pill and is not a second announcement', () => {
  const html = renderEditWeek(buildState(), {});
  const row = sliceBySlot(html, 0);
  const pillAt = row.indexOf('data-tier="0"');
  const chevAt = row.indexOf('class="chevron"');
  assert.notEqual(pillAt, -1);
  assert.notEqual(chevAt, -1);
  assert.ok(chevAt > pillAt, 'the chevron belongs to the row, so it sits past the pill');
  // F27: a control now (it opens the row's picker), but `.ew-open` already
  // names that action, so it stays out of the accessibility tree.
  assert.match(row, /<button type="button" class="chevron" data-slot="0" aria-hidden="true" tabindex="-1">/);
});

test('renderEditWeek: the tier pill says which tier it is and what tapping does', () => {
  const html = renderEditWeek(buildState(), {});
  assert.ok(html.includes('aria-label="Workout 1 is recommended. Tap to switch."'));
  assert.ok(html.includes('aria-label="Workout 5 is extra. Tap to switch."'));
});

// ---------------------------------------------------------------------------
// F27 (P2): the `›` sits in `.ew-right` past the tier pill, at the row's
// right edge (finding 33 put it there -- left of the pill it pointed at
// the wrong control), but it was an inert <span>: tapping the thing that
// says the row opens something did nothing.
// ---------------------------------------------------------------------------

test('renderEditWeek: the chevron opens the same picker the row does', () => {
  const html = renderEditWeek(buildState(), {});
  const match = /<button type="button" class="chevron" data-slot="(\d+)"[^>]*>/.exec(html);

  assert.ok(match, 'the chevron is a control');
  assert.ok(html.includes('aria-hidden="true"'), 'and not a second thing to announce');
  assert.match(html, /class="chevron" data-slot="\d+" aria-hidden="true" tabindex="-1"/);
});

// ---------------------------------------------------------------------------
// Reset to default week (1.4.0)
// ---------------------------------------------------------------------------

test('renderEditWeek: shows the quiet "Reset to default week" two-tap', () => {
  const html = renderEditWeek(buildState(), {});
  assert.match(html, /data-twotap="reset-week-layout">Reset to default week</);
});

test('renderEditWeek: armed shows the confirm label', () => {
  let state = buildState();
  state = { ...state, ui: { twotap: { id: 'reset-week-layout', at: Date.now() } } };
  const html = renderEditWeek(state, {});
  assert.match(
    html,
    /class="two-tap armed" data-twotap="reset-week-layout">Tap again to reset the layout</
  );
});
