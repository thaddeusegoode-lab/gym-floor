import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_WEEK, PROGRAM_VERSION } from '../src/program.js';
import { SCHEMA_V, defaultState, migrate, load, save } from '../src/schema.js';

test('SCHEMA_V is 1', () => {
  assert.equal(SCHEMA_V, 1);
});

test('defaultState() returns a state object with all keys', () => {
  const state = defaultState();
  assert.equal(state.v, SCHEMA_V);
  assert.equal(typeof state.maxes, 'object');
  assert.equal(typeof state.adjusts, 'object');
  assert.equal(typeof state.streaks, 'object');
  assert.equal(typeof state.week, 'object');
  assert.equal(typeof state.cardioMachine, 'string');
  assert.equal(Array.isArray(state.sessions), true);
  assert.equal(state.live, null);
  assert.equal(state.programVersion, PROGRAM_VERSION);
});

test('defaultState() has 7 slots from DEFAULT_WEEK', () => {
  const state = defaultState();
  assert.equal(state.week.slots.length, 7);
  for (let i = 0; i < 7; i++) {
    assert.equal(state.week.slots[i].pairingId, DEFAULT_WEEK[i].pairingId);
    assert.equal(state.week.slots[i].tier, DEFAULT_WEEK[i].tier);
    assert.equal(state.week.slots[i].doneSessionId, null);
  }
});

test('defaultState() seeds bench and squat maxes to 205 and 225', () => {
  const state = defaultState();
  assert.equal(state.maxes['barbell-bench-press'].max, 205);
  assert.equal(state.maxes['barbell-bench-press'].source, 'you');
  assert.equal(state.maxes['barbell-back-squat'].max, 225);
  assert.equal(state.maxes['barbell-back-squat'].source, 'you');
  assert.equal(typeof state.maxes['barbell-bench-press'].setAt, 'string');
  assert.equal(typeof state.maxes['barbell-back-squat'].setAt, 'string');
});

test('defaultState() has week.key as null', () => {
  const state = defaultState();
  assert.equal(state.week.key, null);
});

test('defaultState(now) uses provided date for setAt', () => {
  const now = new Date('2024-01-01T12:00:00Z');
  const state = defaultState(now);
  assert.equal(state.maxes['barbell-bench-press'].setAt, now.toISOString());
  assert.equal(state.maxes['barbell-back-squat'].setAt, now.toISOString());
});

test('migrate({v: 99}) throws Error with message "newer-version"', () => {
  assert.throws(
    () => migrate({ v: 99 }),
    (err) => err.message === 'newer-version'
  );
});

test('migrate({v: 1, maxes: {}}) returns object with all keys of defaultState()', () => {
  const result = migrate({ v: 1, maxes: {} });
  const defaultKeys = Object.keys(defaultState());
  const resultKeys = Object.keys(result);
  assert.deepEqual(resultKeys.sort(), defaultKeys.sort());
});

test('migrate({v: 1, maxes: {}}) keeps the user\'s empty maxes instead of reseeding bench/squat', () => {
  const result = migrate({ v: 1, maxes: {} });
  assert.deepEqual(result.maxes, {});
});

test('migrate fills missing slots from default week', () => {
  const result = migrate({ v: 1, week: { key: null } });
  assert.equal(result.week.slots.length, 7);
  assert.equal(result.week.key, null);
});

test('migrate({v: 1, week: { key: "x" }}) fills slots with 7 default entries while keeping key', () => {
  const result = migrate({ v: 1, week: { key: 'x' } });
  assert.equal(result.week.slots.length, 7);
  assert.equal(result.week.key, 'x');
});

test('load(storage, now) returns defaultState when key is not found', () => {
  const storage = {
    getItem: () => null,
    setItem: () => {},
  };
  const now = new Date('2024-01-01T12:00:00Z');
  const state = load(storage, now);
  assert.equal(state.v, SCHEMA_V);
  assert.equal(state.maxes['barbell-bench-press'].max, 205);
});

test('load(storage, now) returns defaultState when JSON.parse fails', () => {
  const storage = {
    getItem: () => '{garbage',
    setItem: () => {},
  };
  const now = new Date('2024-01-01T12:00:00Z');
  const state = load(storage, now);
  assert.equal(state.v, SCHEMA_V);
  assert.equal(state.maxes['barbell-bench-press'].max, 205);
});

test('load(storage, now) rethrows migrate error for newer-version', () => {
  const storage = {
    getItem: () => JSON.stringify({ v: 99 }),
    setItem: () => {},
  };
  const now = new Date('2024-01-01T12:00:00Z');
  assert.throws(
    () => load(storage, now),
    (err) => err.message === 'newer-version'
  );
});

test('save(storage, state) writes to storage without ui key', () => {
  const storage = {
    data: null,
    getItem: function() {
      return this.data;
    },
    setItem: function(key, value) {
      this.data = value;
    },
  };
  const state = { ...defaultState(), ui: { sheet: 1 } };
  save(storage, state);
  const saved = JSON.parse(storage.data);
  assert.equal(typeof saved.ui, 'undefined');
  assert.equal(saved.v, SCHEMA_V);
});

test('save(storage, state) writes state to storage with correct key', () => {
  const storage = {
    data: {},
    getItem: function(key) {
      return this.data[key];
    },
    setItem: function(key, value) {
      this.data[key] = value;
    },
  };
  const state = defaultState();
  save(storage, state);
  const saved = JSON.parse(storage.getItem('gym-floor'));
  assert.equal(saved.v, SCHEMA_V);
});

// ---------------------------------------------------------------------------
// Foreign/corrupt data must not brick the install: an unknown pairingId
// threw in orderedWeek and pairingLabelFor, and import persists before
// rendering, so every later boot rendered nothing at all.
// ---------------------------------------------------------------------------

test('migrate: an unknown pairingId falls back to the default week slot (pairing and tier)', () => {
  const raw = {
    v: 1,
    week: {
      key: '2026-W49',
      slots: [
        { pairingId: 'legs-and-vibes', tier: 'extra', doneSessionId: 'sX' },
        ...DEFAULT_WEEK.slice(1).map((s) => ({ ...s, doneSessionId: null })),
      ],
    },
  };
  const result = migrate(raw);

  assert.equal(result.week.slots[0].pairingId, DEFAULT_WEEK[0].pairingId);
  assert.equal(result.week.slots[0].tier, DEFAULT_WEEK[0].tier);
  // The rest of the slot is kept as stored.
  assert.equal(result.week.slots[0].doneSessionId, 'sX');
  assert.equal(result.week.slots[1].pairingId, DEFAULT_WEEK[1].pairingId);
});

test('migrate: a known pairingId and tier are left exactly as stored', () => {
  const raw = {
    v: 1,
    week: {
      key: '2026-W49',
      slots: DEFAULT_WEEK.map((s, i) => ({
        pairingId: s.pairingId,
        tier: i === 0 ? 'extra' : s.tier,
        doneSessionId: null,
      })),
    },
  };
  const result = migrate(raw);

  assert.equal(result.week.slots[0].pairingId, DEFAULT_WEEK[0].pairingId);
  assert.equal(result.week.slots[0].tier, 'extra');
});

test('migrate: never aliases raw.week.slots or the slot objects inside it', () => {
  const raw = {
    v: 1,
    week: {
      key: '2026-W49',
      slots: DEFAULT_WEEK.map((s) => ({ ...s, doneSessionId: null })),
    },
  };
  const result = migrate(raw);

  assert.notEqual(result.week.slots, raw.week.slots, 'slots array must be cloned');
  assert.notEqual(result.week.slots[0], raw.week.slots[0], 'each slot must be cloned');

  result.week.slots[0].tier = 'extra';
  result.week.slots.push({ pairingId: 'chest-back', tier: 'extra', doneSessionId: null });
  assert.equal(raw.week.slots[0].tier, DEFAULT_WEEK[0].tier);
  assert.equal(raw.week.slots.length, 7);
});

test('migrate: slims a legacy session whose cards still carry every row', () => {
  const legacyCard = {
    type: 'lift',
    exerciseIds: ['barbell-bench-press'],
    skipped: false,
    rows: [
      {
        exerciseId: 'barbell-bench-press',
        setIndex: 0,
        label: '1',
        prescribedWeight: 175,
        prescribedReps: 5,
        weight: 175,
        reps: 5,
        checked: true,
        checkedAt: 1000,
        restEndsAt: null,
      },
    ],
  };
  const raw = {
    v: 1,
    sessions: [
      {
        id: 's1',
        startedAt: 1000,
        endedAt: 2000,
        pairingId: 'chest-triceps',
        slotIndex: 0,
        programVersion: 1,
        status: 'done',
        cards: [legacyCard],
        sets: [],
        cardio: { machine: 'treadmill', minutes: 20 },
      },
    ],
  };

  const result = migrate(raw);
  const card = result.sessions[0].cards[0];

  assert.deepEqual(Object.keys(card).sort(), ['exerciseIds', 'skipped', 'skippedAt', 'type']);
  assert.equal(card.skippedAt, null);
  assert.deepEqual(card.exerciseIds, ['barbell-bench-press']);
  // The input is never mutated.
  assert.equal(raw.sessions[0].cards[0].rows.length, 1);
});
