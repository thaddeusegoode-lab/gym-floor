// Tiny templating + event-delegation helpers. No DOM access at import time
// (dom.js itself never touches `document`), so it is safe to import from
// Node tests that only exercise render functions.

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escapeHtml(input) {
  return String(input).replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
}

const RAW = Symbol('raw');

/**
 * Wraps a string so `h` interpolates it verbatim (no escaping). Use this to
 * splice in markup built by a previous `h` call or by hand.
 *
 * @param {string} value
 * @returns {{[RAW]: true, toString: () => string}}
 */
export function raw(value) {
  const str = String(value);
  return {
    [RAW]: true,
    toString() {
      return str;
    },
  };
}

function isRaw(value) {
  return value !== null && typeof value === 'object' && value[RAW] === true;
}

function stringifyValue(value) {
  if (Array.isArray(value)) {
    return value.map(stringifyValue).join('');
  }
  if (isRaw(value)) {
    return String(value);
  }
  if (value === null || value === undefined) {
    return '';
  }
  return escapeHtml(value);
}

/**
 * Tagged template that HTML-escapes every interpolated value (arrays are
 * mapped + joined; values wrapped with `raw()` are spliced in verbatim).
 *
 * @param {TemplateStringsArray} strings
 * @param {...*} values
 * @returns {string}
 */
export function h(strings, ...values) {
  let out = strings[0];
  for (let i = 0; i < values.length; i++) {
    out += stringifyValue(values[i]) + strings[i + 1];
  }
  return out;
}

/**
 * Announces `message` in the app's one polite live region (index.html).
 *
 * The region lives outside `#app` on purpose: an announcement written into
 * a screen is destroyed by that screen's next re-render, which for the rest
 * timer is the very same tick. Cleared first and written on a later task so
 * assistive tech sees a real mutation even when the message repeats.
 *
 * @param {string} message
 */
export function announce(message) {
  if (typeof document === 'undefined') return;
  const region = document.getElementById('live-region');
  if (!region) return;
  region.textContent = '';
  if (typeof setTimeout === 'function') {
    setTimeout(() => {
      region.textContent = message;
    }, 50);
  } else {
    region.textContent = message;
  }
}

/**
 * Delegated event listener: listens for `event` on `root`, and invokes
 * `handler(event, matchedElement)` for the nearest ancestor of the actual
 * target (inclusive) matching `selector`, as long as that ancestor is
 * within `root`.
 *
 * @param {Element} root
 * @param {string} selector
 * @param {string} event
 * @param {(event: Event, matched: Element) => void} handler
 */
export function on(root, selector, event, handler) {
  const wrapped = (evt) => {
    const target = evt.target && evt.target.closest ? evt.target.closest(selector) : null;
    if (target && root.contains(target)) {
      handler(evt, target);
    }
  };
  root.addEventListener(event, wrapped);
  if (!root.__listeners) {
    root.__listeners = [];
  }
  root.__listeners.push([event, wrapped]);
}

/**
 * Removes every listener `on()` has registered on `root` and clears the
 * record, so the next `bind*(root, ...)` call starts from zero listeners
 * instead of stacking a duplicate set on top of the old ones.
 *
 * @param {Element} root
 */
export function offAll(root) {
  const listeners = root.__listeners || [];
  for (const [event, wrapped] of listeners) {
    root.removeEventListener(event, wrapped);
  }
  root.__listeners = [];
}
