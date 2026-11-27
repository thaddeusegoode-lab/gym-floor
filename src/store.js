import { save } from './schema.js';

/**
 * Creates a reactive store with get, set, and subscribe methods.
 *
 * @param {object} initial - Initial state
 * @param {object} options - Options object
 * @param {object} options.storage - Storage object with getItem and setItem
 * @returns {object} Store object with get, set, and subscribe methods
 */
export function createStore(initial, { storage }) {
  let current = initial;
  const subscribers = [];
  const queue = [];
  let notifying = false;

  /**
   * Applies fn to the current state, persists it, and notifies every
   * current subscriber exactly once, in subscription order, with that
   * round's resulting state. Iterates over a snapshot of the subscriber
   * list taken at the start of the round so that a subscriber
   * unsubscribing a not-yet-called neighbor during this round does not
   * cause that neighbor to be skipped for this round.
   *
   * @param {function} fn - Function that takes current state and returns new state
   */
  function runRound(fn) {
    const next = fn(current);
    save(storage, next);
    current = next;
    notifying = true;
    const snapshot = subscribers.slice();
    for (const cb of snapshot) {
      cb(current);
    }
    notifying = false;
  }

  return {
    /**
     * Returns the current state.
     * @returns {object} Current state
     */
    get() {
      return current;
    },

    /**
     * Updates the state by applying a function to the current state.
     * Saves the new state to storage and notifies all subscribers.
     *
     * If called from inside a subscriber's notification (reentrantly),
     * the update is queued rather than applied immediately: it is
     * delivered as its own separate, complete round (recompute, save,
     * notify every subscriber once) only after the round currently in
     * progress has finished notifying every subscriber. This guarantees
     * subscribers never see interleaved or stale state and `get()`
     * called during a round's notifications reflects that round's
     * state, not a state queued by an earlier subscriber in the same
     * round.
     *
     * @param {function} fn - Function that takes current state and returns new state
     */
    set(fn) {
      if (notifying) {
        queue.push(fn);
        return;
      }
      runRound(fn);
      while (queue.length > 0) {
        const queuedFn = queue.shift();
        runRound(queuedFn);
      }
    },

    /**
     * Subscribes to state changes.
     * Returns an unsubscribe function that stops notifications for this subscriber.
     *
     * @param {function} fn - Callback function called with new state on updates
     * @returns {function} Unsubscribe function
     */
    subscribe(fn) {
      subscribers.push(fn);
      return () => {
        const index = subscribers.indexOf(fn);
        if (index !== -1) {
          subscribers.splice(index, 1);
        }
      };
    },
  };
}
