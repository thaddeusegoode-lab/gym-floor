import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultState } from '../src/schema.js';
import { renderHistory } from '../src/ui/history.js';
import { maxTrend } from '../src/export.js';

// ---------------------------------------------------------------------------
// Two hand-built sessions: sessionA (done, older, bench 165x5) and
// sessionB (partial, newer, bench 175x5 + an unchecked squat card so the
// recomputed status is 'partial' + a skipped triceps card).
// ---------------------------------------------------------------------------

const sessionA = {
  id: 's-a',
  startedAt: new Date(2026, 10, 20, 9, 0).getTime(),
  endedAt: new Date(2026, 10, 20, 9, 32).getTime(), // 32:00 duration
  pairingId: 'chest-triceps',
  slotIndex: 0,
  programVersion: 1,
  status: 'done',
  cards: [
    {
      type: 'lift',
      exerciseIds: ['barbell-bench-press'],
      skipped: false,
      rows: [
        {
          exerciseId: 'barbell-bench-press',
          setIndex: 0,
          checked: true,
          weight: 165,
          reps: 5,
          prescribedWeight: 165,
          prescribedReps: 5,
        },
      ],
    },
  ],
  sets: [
    {
      sessionId: 's-a',
      exerciseId: 'barbell-bench-press',
      setIndex: 0,
      prescribedWeight: 165,
      prescribedReps: 5,
      weight: 165,
      reps: 5,
      at: new Date(2026, 10, 20, 9, 5).getTime(),
    },
  ],
  cardio: { machine: 'treadmill', minutes: 0 },
};

const sessionB = {
  id: 's-b',
  startedAt: new Date(2026, 10, 27, 9, 0).getTime(),
  endedAt: new Date(2026, 10, 27, 9, 18).getTime(), // 18:00 duration
  pairingId: 'chest-triceps',
  slotIndex: 0,
  programVersion: 1,
  status: 'partial',
  cards: [
    {
      type: 'lift',
      exerciseIds: ['barbell-bench-press'],
      skipped: false,
      rows: [
        {
          exerciseId: 'barbell-bench-press',
          setIndex: 0,
          checked: true,
          weight: 175,
          reps: 5,
          prescribedWeight: 175,
          prescribedReps: 5,
        },
      ],
    },
    {
      type: 'lift',
      exerciseIds: ['barbell-back-squat'],
      skipped: false,
      rows: [
        {
          exerciseId: 'barbell-back-squat',
          setIndex: 0,
          checked: false,
          weight: 225,
          reps: 5,
          prescribedWeight: 225,
          prescribedReps: 5,
        },
      ],
    },
    {
      type: 'lift',
      exerciseIds: ['cable-triceps-pushdown'],
      skipped: true,
      rows: [],
    },
  ],
  sets: [
    {
      sessionId: 's-b',
      exerciseId: 'barbell-bench-press',
      setIndex: 0,
      prescribedWeight: 175,
      prescribedReps: 5,
      weight: 175,
      reps: 5,
      at: new Date(2026, 10, 27, 9, 5).getTime(),
    },
    {
      sessionId: 's-b',
      exerciseId: 'cable-triceps-pushdown',
      skipped: true,
      at: new Date(2026, 10, 27, 9, 10).getTime(),
    },
  ],
  cardio: { machine: 'bike', minutes: 15 },
};

function buildState() {
  return { ...defaultState(), sessions: [sessionA, sessionB] };
}

function withHistoryUi(state, patch) {
  return { ...state, ui: { ...(state.ui || {}), history: patch } };
}

function sliceBySession(html, id) {
  const start = html.indexOf(`data-session="${id}"`);
  assert.notEqual(start, -1, `expected a row for session ${id}`);
  const next = html.indexOf('data-session="', start + 1);
  return html.slice(start, next === -1 ? html.length : next);
}

// ---------------------------------------------------------------------------
// List mode
// ---------------------------------------------------------------------------

test('renderHistory: list mode shows sessions newest first', () => {
  const html = renderHistory(buildState(), {});
  const indexB = html.indexOf('data-session="s-b"');
  const indexA = html.indexOf('data-session="s-a"');
  assert.notEqual(indexA, -1);
  assert.notEqual(indexB, -1);
  assert.ok(indexB < indexA, 'the newer session (s-b) should render before the older one (s-a)');
});

test('renderHistory: each row shows date, workout number, pairing, duration, set count', () => {
  const html = renderHistory(buildState(), {});

  const rowA = sliceBySession(html, 's-a');
  assert.ok(rowA.includes('Fri Nov 20'), 'sessionA date');
  assert.ok(rowA.includes('Workout 1'), 'sessionA workout number');
  assert.ok(rowA.includes('Chest + Triceps'), 'sessionA pairing');
  assert.ok(rowA.includes('32 min'), 'sessionA duration');
  assert.ok(rowA.includes('1 set<'), 'sessionA set count');
  assert.ok(!rowA.includes('partial'), 'sessionA (done) should not carry the partial tag');

  const rowB = sliceBySession(html, 's-b');
  assert.ok(rowB.includes('Fri Nov 27'), 'sessionB date');
  assert.ok(rowB.includes('Workout 1'), 'sessionB workout number');
  assert.ok(rowB.includes('Chest + Triceps'), 'sessionB pairing');
  assert.ok(rowB.includes('18 min'), 'sessionB duration');
  assert.ok(rowB.includes('1 set<'), 'sessionB set count');
  assert.ok(rowB.includes('partial'), 'sessionB (partial) should carry the partial tag');
});

test('renderHistory: list mode contains Export JSON and Import JSON', () => {
  const html = renderHistory(buildState(), {});
  assert.ok(html.includes('Export JSON'));
  assert.ok(html.includes('Import JSON'));
  assert.ok(html.includes('data-export'));
  assert.ok(html.includes('data-import-pick'));
  assert.ok(html.includes('data-import-file'));
});

// ---------------------------------------------------------------------------
// Clear history (1.4.0)
// ---------------------------------------------------------------------------

test('renderHistory: shows the danger-tone "Clear history" two-tap after Export/Import, with a muted note above it', () => {
  const html = renderHistory(buildState(), {});
  const exportIdx = html.indexOf('data-export');
  const noteIdx = html.indexOf('Export first if you want a copy.');
  const clearIdx = html.indexOf('data-twotap="clear-history"');

  assert.notEqual(noteIdx, -1);
  assert.notEqual(clearIdx, -1);
  assert.ok(exportIdx < noteIdx && noteIdx < clearIdx, 'note and control come after Export/Import');
  assert.match(html, /class="two-tap danger" data-twotap="clear-history">Clear history</);
});

test('renderHistory: armed shows the confirm label on Clear history', () => {
  let state = buildState();
  state = { ...state, ui: { twotap: { id: 'clear-history', at: Date.now() } } };
  const html = renderHistory(state, {});
  assert.match(
    html,
    /class="two-tap armed danger" data-twotap="clear-history">Tap again to delete every session</
  );
});

test('renderHistory: with no sessions, shows the empty-state message instead of rows', () => {
  const html = renderHistory({ ...defaultState(), sessions: [] }, {});
  assert.ok(html.includes('No sessions yet. Start one from This week.'));
});

test('renderHistory: lists every lift slug that appears in any session\'s sets as a trend button (logged or skipped; never-touched barbell-back-squat does not qualify)', () => {
  const html = renderHistory(buildState(), {});
  assert.ok(html.includes('data-lift="barbell-bench-press"'));
  assert.ok(html.includes('data-lift="cable-triceps-pushdown"'));
  assert.ok(!html.includes('data-lift="barbell-back-squat"'));
});

// ---------------------------------------------------------------------------
// Session detail mode
// ---------------------------------------------------------------------------

test('renderHistory: session detail lists logged sets as weight x reps and skipped exercises as "Skipped"', () => {
  const html = renderHistory(withHistoryUi(buildState(), { session: 's-b' }), {});
  assert.ok(html.includes('175 lb × 5'));
  assert.ok(html.includes('>Skipped<'));
  assert.ok(html.includes('data-back'));
});

// ---------------------------------------------------------------------------
// Lift trend mode
// ---------------------------------------------------------------------------

test('renderHistory: lift trend for bench renders an svg polyline and the session count', () => {
  const html = renderHistory(withHistoryUi(buildState(), { lift: 'barbell-bench-press' }), {});
  assert.ok(html.includes('<svg'));
  assert.ok(html.includes('<polyline'));
  assert.ok(html.includes('2 sessions'));
});

// ---------------------------------------------------------------------------
// maxTrend against this same fixture (shared with export.test.js's own,
// smaller fixtures -- this one exercises it against full session records).
// ---------------------------------------------------------------------------

test('maxTrend: against the two hand-built sessions, returns two points oldest first', () => {
  const points = maxTrend(buildState(), 'barbell-bench-press');
  assert.deepEqual(points, [
    { at: sessionA.endedAt, weight: 165 },
    { at: sessionB.endedAt, weight: 175 },
  ]);
});

test('renderHistory: a session with an unknown pairingId renders instead of throwing', () => {
  const broken = {
    ...defaultState(),
    sessions: [{ ...sessionA, pairingId: 'legs-and-vibes' }],
  };

  let html;
  assert.doesNotThrow(() => {
    html = renderHistory(broken, {});
  });
  assert.ok(html.includes('Unknown workout'));

  assert.doesNotThrow(() =>
    renderHistory(withHistoryUi(broken, { session: 's-a' }), {})
  );
});

// ---------------------------------------------------------------------------
// Detail mode against the stored (slim card) shape -- finding 7. Groups
// come from the slim cards' exerciseIds, chips from `sets`.
// ---------------------------------------------------------------------------

test('renderHistory: detail renders from slim cards (no rows) -- chips from sets, plus "skipped"', () => {
  const slimB = {
    ...sessionB,
    cards: sessionB.cards.map((c) => ({
      type: c.type,
      exerciseIds: c.exerciseIds,
      skipped: c.skipped,
      skippedAt: c.skipped ? sessionB.startedAt + 1000 : null,
    })),
  };
  const state = withHistoryUi({ ...defaultState(), sessions: [slimB] }, { session: 's-b' });
  const html = renderHistory(state, {});

  assert.ok(html.includes('175 lb × 5'));
  assert.ok(html.includes('>Skipped<'));
  assert.ok(html.includes('Barbell Bench Press'));
  assert.ok(html.includes('Cable Triceps Pushdown'));
});

test('renderHistory: a card skipped after a logged set shows both the set and the skip', () => {
  const session = {
    ...sessionA,
    id: 's-c',
    status: 'partial',
    cards: [
      {
        type: 'lift',
        exerciseIds: ['barbell-bench-press'],
        skipped: true,
        skippedAt: sessionA.startedAt + 2000,
      },
    ],
    sets: [
      ...sessionA.sets,
      {
        sessionId: 's-c',
        exerciseId: 'barbell-bench-press',
        skipped: true,
        at: sessionA.startedAt + 2000,
      },
    ],
  };
  const state = withHistoryUi({ ...defaultState(), sessions: [session] }, { session: 's-c' });
  const html = renderHistory(state, {});

  assert.ok(html.includes('165 lb × 5'), 'the set logged before the skip is still shown');
  assert.ok(html.includes('>Skipped<'));
});

// ---------------------------------------------------------------------------
// Finding 32: the empty state rendered the LIFTS label and an empty row --
// a heading over nothing.
// ---------------------------------------------------------------------------

test('renderHistory: with no sessions there is no Lifts heading over nothing', () => {
  const html = renderHistory({ ...defaultState(), sessions: [] }, {});
  assert.ok(html.includes('No sessions yet.'));
  assert.ok(!html.includes('>Lifts<'));
  assert.ok(!html.includes('hist-lifts'));
});

test('renderHistory: with sessions the Lifts heading and its trend buttons are back', () => {
  const html = renderHistory(buildState(), {});
  assert.ok(html.includes('>Lifts<'));
  assert.ok(html.includes('hist-lifts'));
});

// ---------------------------------------------------------------------------
// F13 (P1): a skipped exercise read as a completed one -- the detail
// showed `Plank / 45 s / 45 s / 45 s / skipped`, three sets that never
// happened with the state word trailing. A skipped group says so in a tag,
// with its name in --muted and no chips.
// ---------------------------------------------------------------------------

// The slice of `html` holding one exercise group, by its name: from the
// group container that opens it to the next one (or the end).
function group(html, name) {
  const at = html.indexOf(name);
  assert.notEqual(at, -1, `expected a group for ${name}`);
  const bounds = [...html.matchAll(/<div class="hist-group(?: skipped)?">/g)].map((m) => m.index);
  const start = bounds.filter((i) => i < at).pop();
  assert.notEqual(start, undefined, `${name} is not inside a group`);
  const next = bounds.find((i) => i > at);
  return html.slice(start, next === undefined ? html.length : next);
}

test('renderHistory: a skipped exercise with nothing logged shows a tag and no chips', () => {
  const html = renderHistory(withHistoryUi(buildState(), { session: 's-b' }), {});
  const skipped = group(html, 'Cable Triceps Pushdown');

  assert.ok(skipped.includes('hist-group skipped'), skipped);
  assert.ok(skipped.includes('>Skipped<'), 'the state is a tag, not a trailing word');
  assert.ok(!skipped.includes('hist-chip'), 'no chips at all -- none of it happened');
  assert.ok(!skipped.includes('&mdash;'), 'and no em-dash placeholder either');
});

test('renderHistory: a completed exercise is untouched by the skipped treatment', () => {
  const html = renderHistory(withHistoryUi(buildState(), { session: 's-b' }), {});
  const bench = group(html, 'Barbell Bench Press');

  assert.ok(!bench.includes('skipped'));
  assert.ok(bench.includes('hist-chip'));
});

test('renderHistory: sets logged before a skip are still a record', () => {
  const session = {
    ...sessionA,
    id: 's-d',
    status: 'partial',
    cards: [
      {
        type: 'lift',
        exerciseIds: ['barbell-bench-press'],
        skipped: true,
        skippedAt: sessionA.startedAt + 2000,
      },
    ],
    sets: [...sessionA.sets, { sessionId: 's-d', exerciseId: 'barbell-bench-press', skipped: true, at: sessionA.startedAt + 2000 }],
  };
  const html = renderHistory(
    withHistoryUi({ ...defaultState(), sessions: [session] }, { session: 's-d' }),
    {}
  );

  assert.ok(html.includes('hist-group skipped'), 'the group still reads as skipped');
  assert.ok(html.includes('>Skipped<'));
  assert.ok(html.includes('165 lb × 5'), 'the set that did happen is not deleted from the record');
});

// ---------------------------------------------------------------------------
// F21 (P2): the row led with `Workout 1` for a slot Home may now call 4 --
// correct as a record, confusing as a label. The pairing is what names a
// session; the slot number trails it in the secondary voice.
// F22 (P2): History dropped the unit from every weight -- `130 × 5` where
// the session screen and PRODUCT.md both say `130 lb × 5`.
// F23 (P2): cardio was listed after the three core exercises, though it
// ran fifth of eight.
// ---------------------------------------------------------------------------

test('renderHistory: a row leads with the pairing, then the workout number', () => {
  const rowA = sliceBySession(renderHistory(buildState(), {}), 's-a');
  const pairingAt = rowA.indexOf('Chest + Triceps');
  const workoutAt = rowA.indexOf('Workout 1');

  assert.notEqual(pairingAt, -1);
  assert.notEqual(workoutAt, -1);
  assert.ok(pairingAt < workoutAt, 'the pairing names the session');
  assert.match(rowA, /class="hist-pairing"[^>]*>Chest \+ Triceps</);
});

test('renderHistory: a logged weight carries its unit', () => {
  const html = renderHistory(withHistoryUi(buildState(), { session: 's-b' }), {});
  assert.ok(html.includes('175 lb × 5'));
  assert.ok(!/>175 × 5</.test(html), 'never the bare number');
});

test('renderHistory: cardio appears where it ran, not after the core work', () => {
  const session = {
    ...sessionB,
    id: 's-e',
    cards: [
      { type: 'lift', exerciseIds: ['barbell-bench-press'], skipped: false },
      { type: 'cardio', exerciseIds: [], skipped: false },
      { type: 'core', exerciseIds: ['plank'], skipped: false },
    ],
  };
  const html = renderHistory(
    withHistoryUi({ ...defaultState(), sessions: [session] }, { session: 's-e' }),
    {}
  );

  const benchAt = html.indexOf('Barbell Bench Press');
  const cardioAt = html.indexOf('hist-cardio');
  const plankAt = html.indexOf('Plank');

  assert.ok(benchAt < cardioAt, 'cardio ran after the bench');
  assert.ok(cardioAt < plankAt, 'and before the core work');
  assert.match(html, /class="hist-cardio muted">Bike &middot; 15 min</);
});

test('renderHistory: a record with no cardio card still shows the cardio it logged', () => {
  // The hand-built fixtures predate the cardio card in `cards`.
  const html = renderHistory(withHistoryUi(buildState(), { session: 's-b' }), {});
  assert.match(html, /class="hist-cardio muted">Bike &middot; 15 min</);
});

// ---------------------------------------------------------------------------
// F28 (P3): on the anchor-download path `Export JSON` changed nothing in
// the DOM, printed nothing, and said nothing -- the only silent branch of
// the three.
// ---------------------------------------------------------------------------

test('renderHistory: an export note renders when one is set', () => {
  const html = renderHistory(withHistoryUi(buildState(), { exportNote: 'Saved gym-floor-2026-11-29.json' }), {});
  assert.ok(html.includes('Saved gym-floor-2026-11-29.json'));
  assert.ok(html.includes('hist-note'));
});

// ---------------------------------------------------------------------------
// F30 (P3): a one-session trend was a bare value with no chart and nothing
// saying what would make it one.
// ---------------------------------------------------------------------------

test('renderHistory: a single-session trend says what a second session buys', () => {
  const single = { ...defaultState(), sessions: [sessionA] };
  const html = renderHistory(withHistoryUi(single, { lift: 'barbell-bench-press' }), {});

  assert.ok(html.includes('165 lb'));
  assert.ok(html.includes('1 session'));
  assert.match(html, /after another session/i);
});
