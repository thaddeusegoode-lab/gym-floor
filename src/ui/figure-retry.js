// Figures on bad gym signal. An <img> that fails to download never tries
// again by itself, so one dropped request left an empty well for the rest of
// the exercise. This shows the still and keeps trying for the animation.

const FIRST_WAIT_MS = 1000;
const MAX_WAIT_MS = 15000;

const probe = (url, ok, fail) => {
  const img = new Image();
  img.onload = ok;
  img.onerror = fail;
  img.src = url;
};

/**
 * Swaps a failed figure to its still, then retries the original source with
 * growing waits until it loads or the figure leaves the screen (a re-render
 * makes a new <img>, which starts its own loop if it fails too).
 *
 * @param {HTMLImageElement} img
 * @param {object} [deps] - replaced in tests
 */
export function retryFigure(img, { load = probe, later = setTimeout } = {}) {
  if (img.__retrying) return;
  img.__retrying = true;

  const wanted = img.getAttribute('src');
  const still = wanted.replace(/(-still)?\.webp$/, '-still.webp');
  if (still !== wanted) img.src = still;

  const attempt = (n) => {
    later(() => {
      if (!img.isConnected) return;
      load(
        wanted,
        () => {
          img.__retrying = false;
          img.src = wanted;
        },
        () => attempt(n + 1)
      );
    }, Math.min(MAX_WAIT_MS, FIRST_WAIT_MS * 2 ** n));
  };
  attempt(0);
}

/** Image errors do not bubble, hence one capturing listener for every screen. */
export function watchFigures(doc) {
  doc.addEventListener(
    'error',
    (evt) => {
      const el = evt.target;
      if (el && el.tagName === 'IMG' && el.closest('.figure, .figure-wrap')) {
        retryFigure(el);
      }
    },
    true
  );
}
