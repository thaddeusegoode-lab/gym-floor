import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_WEEK, PROGRAM_VERSION } from '../src/program.js';
import { SCHEMA_V, defaultState, migrate, load, save } from '../src/schema.js';

test('SCHEMA_V is 3', () => {
  assert.equal(SCHEMA_V, 3);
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
  assert.deepEqual(state.lives, {});
  assert.equal(state.activeSlot, null);
  assert.ok(!('live' in state), 'v2 has no singular `live` key');
  assert.equal(state.programVersion, PROGRAM_VERSION);
  assert.equal(state.bodyWeight, 215);
  assert.equal(state.setupDone, false);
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

// ---------------------------------------------------------------------------
// Schema v2: one in-progress session per workout. v1's single `live` became
// `lives` (keyed by slotIndex) plus `activeSlot` (whichever one the session
// screen is showing). A v1 state carrying a live session migrates it into
// `lives` under its own slot and opens it.
// ---------------------------------------------------------------------------

test('migrate: a v1 state with a live session moves it into lives and opens that slot', () => {
  const live = { id: 's1', slotIndex: 3, cardIndex: 2, cards: [], lastTouchedAt: 10 };
  const result = migrate({ v: 1, live });

  assert.equal(result.v, 3);
  assert.deepEqual(Object.keys(result.lives), ['3']);
  assert.deepEqual(result.lives[3], live);
  assert.equal(result.activeSlot, 3);
  assert.ok(!('live' in result), 'the singular `live` key is gone');
});

test('migrate: a v1 state with live: null yields empty lives and no active slot', () => {
  const result = migrate({ v: 1, live: null });

  assert.equal(result.v, 3);
  assert.deepEqual(result.lives, {});
  assert.equal(result.activeSlot, null);
  assert.ok(!('live' in result));
});

test('migrate: a v1 state with no live key at all still yields empty lives', () => {
  const result = migrate({ v: 1, maxes: {} });
  assert.deepEqual(result.lives, {});
  assert.equal(result.activeSlot, null);
});

test('migrate: idempotent on a v2 state -- two in-progress sessions and the active slot survive', () => {
  const lives = {
    1: { id: 'a', slotIndex: 1, cardIndex: 0, cards: [] },
    3: { id: 'b', slotIndex: 3, cardIndex: 5, cards: [] },
  };
  const once = migrate({ v: 2, lives, activeSlot: 3 });
  const twice = migrate(once);

  assert.deepEqual(Object.keys(once.lives).sort(), ['1', '3']);
  assert.equal(once.activeSlot, 3);
  assert.equal(once.lives[3].cardIndex, 5);
  assert.deepEqual(twice.lives, once.lives);
  assert.equal(twice.activeSlot, 3);
});

test('migrate: a v1 live session migrates even alongside legacy sessions needing slimming', () => {
  const result = migrate({
    v: 1,
    live: { id: 's9', slotIndex: 0, cardIndex: 1, cards: [] },
    sessions: [
      { id: 'old', cards: [{ type: 'lift', exerciseIds: ['x'], skipped: false, rows: [{ checked: true }] }] },
    ],
  });

  assert.equal(result.activeSlot, 0);
  assert.equal(result.lives[0].id, 's9');
  assert.ok(!('rows' in result.sessions[0].cards[0]), 'legacy session cards are still slimmed');
});

test('migrate({v: 4}) still throws newer-version', () => {
  assert.throws(
    () => migrate({ v: 4 }),
    (err) => err.message === 'newer-version'
  );
});

// ---------------------------------------------------------------------------
// Schema v3: starting weights. Three numbers (body weight, bench, squat)
// replace walking every lift one at a time; `bodyWeight` and `setupDone`
// are new top-level keys so an existing v2 install sees the setup screen
// exactly once, then never again.
// ---------------------------------------------------------------------------

test('migrate: a v2 state with no bodyWeight/setupDone gets both added (v2 -> v3)', () => {
  const result = migrate({ v: 2, maxes: {}, lives: {}, activeSlot: null });

  assert.equal(result.v, 3);
  assert.equal(result.bodyWeight, 215);
  assert.equal(result.setupDone, false);
});

test('migrate: idempotent on v3 -- a real bodyWeight/setupDone survive a second migrate', () => {
  const once = migrate({ v: 2, bodyWeight: 180, setupDone: true });
  const twice = migrate(once);

  assert.equal(once.v, 3);
  assert.equal(once.bodyWeight, 180);
  assert.equal(once.setupDone, true);
  assert.equal(twice.bodyWeight, 180);
  assert.equal(twice.setupDone, true);
});

test('migrate: a v1 state chains all the way to v3 with bodyWeight/setupDone defaults', () => {
  const result = migrate({ v: 1, maxes: {} });

  assert.equal(result.v, 3);
  assert.equal(result.bodyWeight, 215);
  assert.equal(result.setupDone, false);
});
