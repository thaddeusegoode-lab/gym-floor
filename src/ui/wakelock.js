// Screen Wake Lock -- keeps the display on while a session is in
// progress. No DOM/navigator access at import time (so this module is
// safe to import from Node tests); every call is guarded with a
// `typeof navigator !== 'undefined'` check.

/**
 * Factory function to create acquire/release functions with a given navigator.
 * Allows testing by injecting a fake navigator.
 */
export function createWakeLock(getNavigator = () => globalThis.navigator) {
  let sentinel = null;
  let wanted = false;
  let requestInFlight = false;
  let listenerRegistered = false;

  /**
   * Requests a screen wake lock (when the API is available) and remembers
   * that one is wanted, so a later `visibilitychange` back to visible
   * re-acquires it (the OS releases wake locks when a tab is hidden).
   * No-op (but still sets `wanted`) where `navigator.wakeLock` isn't
   * available.
   */
  async function acquire() {
    wanted = true;

    // If sentinel is already held, nothing to do
    if (sentinel) {
      return;
    }

    const navigator = getNavigator();
    if (typeof navigator === 'undefined' || !navigator.wakeLock) {
      return;
    }

    // Prevent duplicate requests if acquire is called multiple times before resolving
    if (requestInFlight) {
      return;
    }

    requestInFlight = true;

    try {
      const resolvedSentinel = await navigator.wakeLock.request('screen');
      requestInFlight = false;

      // If wanted is still true, keep the sentinel; otherwise release it immediately
      if (wanted) {
        sentinel = resolvedSentinel;
      } else {
        const result = resolvedSentinel.release();
        if (result && typeof result.catch === 'function') {
          result.catch(() => {});
        }
      }
    } catch {
      requestInFlight = false;
      // Not every context grants a wake lock (e.g. hidden tab, no HTTPS).
      // Nothing else depends on it, so just leave the screen un-locked.
    }
  }

  /**
   * Releases the held wake lock (if any) and clears `wanted`, so the
   * `visibilitychange` listener below stops re-acquiring.
   */
  function release() {
    wanted = false;
    if (sentinel) {
      const result = sentinel.release();
      if (result && typeof result.catch === 'function') {
        result.catch(() => {});
      }
      sentinel = null;
    }
  }

  // Set up the visibilitychange listener only if document is available and only once
  if (typeof document !== 'undefined' && !listenerRegistered) {
    listenerRegistered = true;
    document.addEventListener('visibilitychange', () => {
      if (wanted && document.visibilityState === 'visible') {
        acquire();
      }
    });
  }

  return { acquire, release };
}

// Create a default instance using the global navigator
const defaultInstance = createWakeLock(() =>
  typeof globalThis !== 'undefined' ? globalThis.navigator : undefined
);

export const acquire = defaultInstance.acquire;
export const release = defaultInstance.release;
