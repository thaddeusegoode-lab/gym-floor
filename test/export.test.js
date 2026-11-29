import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultState } from '../src/schema.js';
import {
  serialize,
  parseImport,
  maxTrend,
  exportFilename,
  exportStrategy,
} from '../src/export.js';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function benchSet(overrides = {}) {
  return {
    sessionId: 's1',
    exerciseId: 'barbell-bench-press',
    setIndex: 0,
    prescribedWeight: 175,
    prescribedReps: 5,
    weight: 175,
    reps: 5,
    at: 1500,
    ...overrides,
  };
}

function sessionFixture(overrides = {}) {
  return {
    id: 's1',
    startedAt: 1000,
    endedAt: 2000,
    pairingId: 'chest-triceps',
    slotIndex: 0,
    programVersion: 1,
    status: 'done',
    cards: [],
    sets: [benchSet()],
    cardio: { machine: 'treadmill', minutes: 20 },
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// serialize / parseImport
// ---------------------------------------------------------------------------

test('serialize: strips ui, 2-space indented JSON', () => {
  const state = { ...defaultState(), ui: { exercises: ['x'] } };
  const text = serialize(state);
  assert.ok(!text.includes('"ui"'));
  assert.ok(text.includes('\n  "v"'), 'expected 2-space indentation');
});

test('parseImport: round-trips through migrate, dropping ui', () => {
  const full = { ...defaultState(), sessions: [sessionFixture()], ui: { exercises: ['x'] } };
  const { ui: _ui, ...withoutUi } = full;

  const result = parseImport(serialize(full));
  assert.deepEqual(result, withoutUi);
});

test('parseImport: a newer schema version throws newer-version', () => {
  assert.throws(() => parseImport('{"v":99}'), { message: 'newer-version' });
});

test('parseImport: invalid JSON throws not-json', () => {
  assert.throws(() => parseImport('nope'), { message: 'not-json' });
});

// ---------------------------------------------------------------------------
// maxTrend
// ---------------------------------------------------------------------------

test('maxTrend: one point per session with a non-skip set for the slug, oldest first, using the max weight logged', () => {
  const older = sessionFixture({
    id: 's1',
    endedAt: 1000,
    sets: [
      benchSet({ sessionId: 's1', setIndex: 0, weight: 160, reps: 5 }),
      benchSet({ sessionId: 's1', setIndex: 1, weight: 165, reps: 5 }),
    ],
  });
  const newer = sessionFixture({
    id: 's2',
    endedAt: 2000,
    sets: [benchSet({ sessionId: 's2', setIndex: 0, weight: 175, reps: 5 })],
  });
  const state = { ...defaultState(), sessions: [older, newer] };

  assert.deepEqual(maxTrend(state, 'barbell-bench-press'), [
    { at: 1000, weight: 165 },
    { at: 2000, weight: 175 },
  ]);
});

test('maxTrend: a session whose only set for the slug is skipped contributes no point', () => {
  const session = sessionFixture({
    sets: [{ sessionId: 's1', exerciseId: 'barbell-bench-press', skipped: true, at: 1500 }],
  });
  const state = { ...defaultState(), sessions: [session] };
  assert.deepEqual(maxTrend(state, 'barbell-bench-press'), []);
});

// ---------------------------------------------------------------------------
// exportFilename
// ---------------------------------------------------------------------------

test('exportFilename: local date, zero-padded, gym-floor-YYYY-MM-DD.json', () => {
  assert.equal(exportFilename(new Date(2026, 10, 30)), 'gym-floor-2026-11-30.json');
});

// ---------------------------------------------------------------------------
// exportStrategy: iOS home-screen apps have no download manager, so
// `a.download` being defined is not enough -- Export was a silent no-op
// there. Share sheet first, then the copyable textarea, then the anchor.
// ---------------------------------------------------------------------------

test('exportStrategy: file sharing available wins, even in standalone', () => {
  assert.equal(
    exportStrategy({ canShareFiles: true, standalone: true, hasDownload: true }),
    'share'
  );
});

test('exportStrategy: iOS standalone with no file sharing falls back to the textarea', () => {
  assert.equal(
    exportStrategy({ canShareFiles: false, standalone: true, hasDownload: true }),
    'textarea'
  );
});

test('exportStrategy: a normal browser tab downloads', () => {
  assert.equal(
    exportStrategy({ canShareFiles: false, standalone: false, hasDownload: true }),
    'download'
  );
});

test('exportStrategy: no download support at all still gets the textarea', () => {
  assert.equal(
    exportStrategy({ canShareFiles: false, standalone: false, hasDownload: false }),
    'textarea'
  );
});
