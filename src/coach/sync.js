// Talks to the coach's server: sends finished workouts, then fetches the
// plan. Everything is saved on the phone first, so a gym with no signal
// loses nothing; the next successful run catches up.

import { applyPlan, delivered } from './plan.js';

const TIMEOUT_MS = 15000;

/**
 * @param {object} opts
 * @param {object} opts.store
 * @param {Function} [opts.fetch]
 * @param {() => boolean} [opts.busy] - true while a re-render would lose
 *   typing; the run then stops and leaves its work for the next one
 */
export function createSync({ store, fetch = globalThis.fetch.bind(globalThis), busy = () => false, now = Date.now }) {
  let running = null;
  let again = false;

  async function call(path, init = {}) {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
    try {
      return await fetch(path, { ...init, cache: 'no-store', signal: abort.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  const setStatus = (status) => {
    if (store.get().coach.status !== status) {
      store.set((s) => ({ ...s, coach: { ...s.coach, status } }));
    }
  };

  async function once() {
    const skip = new Set();
    for (;;) {
      const log = store.get().coach.outbox.find((l) => !skip.has(l));
      if (!log) break;
      const res = await call('./api/log', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(log),
      });
      if (res.status === 404) return setStatus('off');
      if (busy()) return undefined;
      if (res.ok) store.set((s) => delivered(s, log));
      else skip.add(log); // kept, and tried again next time
    }
    const res = await call('./api/plan');
    if (res.status === 404) return setStatus('off');
    if (!res.ok || busy()) return undefined;
    const data = await res.json();
    if (applyPlan(store.get(), data, now()) !== store.get()) {
      store.set((s) => applyPlan(s, data, now()));
    }
    return undefined;
  }

  return function run() {
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      do {
        again = false;
        try {
          await once();
        } catch {
          // No signal. The outbox is still on the phone.
        }
      } while (again);
      running = null;
    })();
    return running;
  };
}
