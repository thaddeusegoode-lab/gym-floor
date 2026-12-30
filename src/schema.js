import { DEFAULT_WEEK, PAIRING_IDS, PROGRAM_VERSION } from './program.js';
import { slimCard } from './session.js';
import { registerCoach } from './coach/plan.js';

export const SCHEMA_V = 3;

// Exported so the app shell's recovery screen can clear exactly this key
// without hard-coding the string a second time.
export const STORAGE_KEY = 'gym-floor';

/**
 * Returns the default state object for a new user.
 * Seeds maxes for barbell-bench-press (205) and barbell-back-squat (225).
 * All other state is initialized to empty or null values.
 *
 * @param {Date} now - Date to use for setAt timestamps (defaults to new Date())
 * @returns {object} Default state object
 */
export function defaultState(now = new Date()) {
  const isoNow = now.toISOString();
  return {
    v: SCHEMA_V,
    // v3: Henry's body weight and whether he has been through the starting-
    // weights screen. A new install starts false so boot() routes there
    // once; an existing install gets both from `migrate`'s default-fill
    // below, so it sees the screen exactly once too.
    bodyWeight: 215,
    setupDone: false,
    maxes: {
      'barbell-bench-press': {
        max: 205,
        source: 'you',
        setAt: isoNow,
      },
      'barbell-back-squat': {
        max: 225,
        source: 'you',
        setAt: isoNow,
      },
    },
    adjusts: {},
    streaks: {},
    week: {
      key: null,
      slots: DEFAULT_WEEK.map((s) => ({
        ...s,
        doneSessionId: null,
      })),
    },
    cardioMachine: 'treadmill',
    sessions: [],
    // v2: one in-progress session per workout, keyed by slotIndex, plus
    // whichever of them the session screen currently has open. v1 held a
    // single `live` and locked every other workout behind it.
    lives: {},
    activeSlot: null,
    programVersion: PROGRAM_VERSION,
  };
}

/**
 * Clones a stored slot, replacing a `pairingId` this build does not know
 * with the default week's pairing (and tier) for that position.
 *
 * An unknown id is not hypothetical: an import, a hand-edited export, or a
 * state written by a newer build can carry one, and it used to throw deep
 * inside `orderedWeek`/`pairingLabelFor` -- after the import had already
 * been persisted, so every later boot rendered nothing.
 */
function migrateSlot(slot, index) {
  const fallback = DEFAULT_WEEK[index % DEFAULT_WEEK.length];
  if (PAIRING_IDS.includes(slot.pairingId)) {
    return { ...slot };
  }
  return { ...slot, pairingId: fallback.pairingId, tier: fallback.tier };
}

/**
 * Migrates raw stored data to the current schema version.
 * Throws Error('newer-version') if the stored version is newer than SCHEMA_V.
 * Fills missing keys from defaultState, with nested week.slots merged properly
 * (each slot cloned and its pairingId validated against PAIRING_IDS).
 * Never mutates the input raw object, and never aliases any part of it.
 *
 * v1 -> v2: the single `live` session becomes an entry of `lives` under its
 * own `slotIndex`, and `activeSlot` opens it (so a lifter mid-workout when
 * the app updates lands back on the card he was on). Idempotent on v2.
 *
 * v2 -> v3: `bodyWeight` and `setupDone` are both flat, unconditional
 * fields, so they need no migration step of their own -- the
 * `{ ...defaults, ...raw }` merge below already fills them from
 * `defaultState()` whenever `raw` does not carry them (same mechanism that
 * already carries `cardioMachine`/`programVersion` through from v1), and
 * leaves a real stored value alone on every later migrate. Idempotent on
 * v3.
 *
 * @param {object} raw - Raw state object (possibly from storage, possibly outdated)
 * @returns {object} Migrated state object
 */
export function migrate(raw) {
  if (raw.v > SCHEMA_V) {
    throw new Error('newer-version');
  }

  // A coach's workouts have to be known before their slots are validated.
  if (raw.coach) {
    registerCoach(raw.coach);
  }

  const defaults = defaultState();
  const result = { ...defaults, ...raw, v: SCHEMA_V };

  // v1 -> v2. `live` is dropped either way: leaving it behind would give
  // two sources of truth for the same session, and the one every reader
  // now uses is `lives[activeSlot]` (session.js's `activeLive`).
  if ('live' in result) {
    const live = result.live;
    delete result.live;
    if (live && typeof live.slotIndex === 'number') {
      result.lives = { [live.slotIndex]: live };
      result.activeSlot = live.slotIndex;
    } else {
      result.lives = {};
      result.activeSlot = null;
    }
  }
  if (!result.lives || typeof result.lives !== 'object') {
    result.lives = {};
  }
  if (result.activeSlot === undefined) {
    result.activeSlot = null;
  }

  // Merge week: keep the stored key, fill slots from the default week when
  // they are missing, and clone + validate them when they are present (so
  // `result` never shares slot objects with `raw`).
  if (raw.week) {
    const slots = Array.isArray(raw.week.slots) ? raw.week.slots : defaults.week.slots;
    result.week = { ...defaults.week, ...raw.week, slots: slots.map(migrateSlot) };
  }

  // Sessions written before the cards/sets split carried every row twice
  // (~10 KB a session). Slim them on the way in.
  if (Array.isArray(raw.sessions)) {
    result.sessions = raw.sessions.map((session) => ({
      ...session,
      cards: Array.isArray(session.cards) ? session.cards.map(slimCard) : [],
    }));
  }

  return result;
}

/**
 * Loads state from storage.
 * - If storage key is not found, returns defaultState(now)
 * - If JSON.parse fails, returns defaultState(now)
 * - Otherwise calls migrate on the parsed JSON
 * - If migrate throws 'newer-version', rethrows it (the UI will show it)
 *
 * @param {object} storage - Object with getItem(key) and setItem(key, value)
 * @param {Date} now - Date to use for defaultState if needed
 * @returns {object} Migrated state object
 */
export function load(storage, now = new Date()) {
  const raw = storage.getItem(STORAGE_KEY);
  if (raw === null) {
    return defaultState(now);
  }
  try {
    const parsed = JSON.parse(raw);
    return migrate(parsed);
  } catch (err) {
    // JSON parse error or newer-version error
    if (err.message === 'newer-version') {
      throw err;
    }
    // Other parse errors: return default
    return defaultState(now);
  }
}

/**
 * Saves state to storage.
 * Removes the top-level `ui` key if present before serializing.
 * Uses storage.setItem(STORAGE_KEY, JSON.stringify(stateWithoutUi))
 *
 * @param {object} storage - Object with getItem(key) and setItem(key, value)
 * @param {object} state - State to save
 */
export function save(storage, state) {
  const { ui: _, ...stateWithoutUi } = state;
  storage.setItem(STORAGE_KEY, JSON.stringify(stateWithoutUi));
}
