import { DEFAULT_WEEK, PROGRAM_VERSION } from './program.js';

export const SCHEMA_V = 1;
const STORAGE_KEY = 'gym-floor';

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
    live: null,
    programVersion: PROGRAM_VERSION,
  };
}

/**
 * Migrates raw stored data to the current schema version.
 * Throws Error('newer-version') if the stored version is newer than SCHEMA_V.
 * Fills missing keys from defaultState, with nested week.slots merged properly.
 * Never mutates the input raw object.
 *
 * @param {object} raw - Raw state object (possibly from storage, possibly outdated)
 * @returns {object} Migrated state object
 */
export function migrate(raw) {
  if (raw.v > SCHEMA_V) {
    throw new Error('newer-version');
  }

  const defaults = defaultState();
  const result = { ...defaults, ...raw, v: SCHEMA_V };

  // Merge week: if week exists in raw, use it but fill in missing slots
  if (raw.week) {
    result.week = { ...defaults.week, ...raw.week };
    // If raw.week has slots, use them; otherwise fill from default
    if (raw.week.slots) {
      result.week.slots = raw.week.slots;
    }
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
