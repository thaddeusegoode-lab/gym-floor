// Screen Wake Lock -- keeps the display on while a session is in
// progress. No DOM/navigator access at import time (so this module is
// safe to import from Node tests); every call is guarded with a
// `typeof navigator !== 'undefined'` check.

let sentinel = null;
let wanted = false;

/**
 * Requests a screen wake lock (when the API is available) and remembers
 * that one is wanted, so a later `visibilitychange` back to visible
 * re-acquires it (the OS releases wake locks when a tab is hidden).
 * No-op (but still sets `wanted`) where `navigator.wakeLock` isn't
 * available.
 */
export async function acquire() {
  wanted = true;
  if (typeof navigator === 'undefined' || !navigator.wakeLock) {
    return;
  }
  try {
    sentinel = await navigator.wakeLock.request('screen');
  } catch {
    // Not every context grants a wake lock (e.g. hidden tab, no HTTPS).
    // Nothing else depends on it, so just leave the screen un-locked.
  }
}

/**
 * Releases the held wake lock (if any) and clears `wanted`, so the
 * `visibilitychange` listener below stops re-acquiring.
 */
export function release() {
  wanted = false;
  if (sentinel) {
    sentinel.release().catch(() => {});
    sentinel = null;
  }
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (wanted && document.visibilityState === 'visible') {
      acquire();
    }
  });
}
