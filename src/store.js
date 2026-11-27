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
     * @param {function} fn - Function that takes current state and returns new state
     */
    set(fn) {
      const next = fn(current);
      save(storage, next);
      current = next;
      subscribers.forEach((cb) => cb(next));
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
