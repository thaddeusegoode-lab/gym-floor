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

test('renderHistory: session detail lists logged sets as weight x reps and skipped exercises as "skipped"', () => {
  const html = renderHistory(withHistoryUi(buildState(), { session: 's-b' }), {});
  assert.ok(html.includes('175 × 5'));
  assert.ok(html.includes('skipped'));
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

  assert.ok(html.includes('175 × 5'));
  assert.ok(html.includes('skipped'));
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

  assert.ok(html.includes('165 × 5'), 'the set logged before the skip is still shown');
  assert.ok(html.includes('skipped'));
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
