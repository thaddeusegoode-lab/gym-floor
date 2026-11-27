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
  root.addEventListener(event, (evt) => {
    const target = evt.target && evt.target.closest ? evt.target.closest(selector) : null;
    if (target && root.contains(target)) {
      handler(evt, target);
    }
  });
}
