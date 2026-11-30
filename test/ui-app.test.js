import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';

// ---------------------------------------------------------------------------
// Finding 1: stale tick after leaving a session
// When leaving session via navigation, root.__tick must be cleared
// ---------------------------------------------------------------------------

test('app.js: clearInterval(root.__tick) is called when leaving session', () => {
  const appJsPath = path.join(import.meta.url, '../../src/ui/app.js');
  const content = fs.readFileSync(new URL(appJsPath, import.meta.url), 'utf-8');

  // Check that clearInterval(root.__tick) exists in the file
  assert.match(content, /clearInterval\(root\.__tick\)/, 'clearInterval(root.__tick) must exist in app.js');

  // Check that it's guarded by previousScreen === 'session' check
  assert.match(
    content,
    /previousScreen\s*===\s*['"]session['"].*?clearInterval\(root\.__tick\)/s,
    'clearInterval(root.__tick) must be guarded by previousScreen === "session" check'
  );
});

// ---------------------------------------------------------------------------
// Finding 2: tab bar clearance ignores the safe area
// Tab bar padding must account for safe area inset
// ---------------------------------------------------------------------------

test('app.css: has-tabs padding includes safe area and calc', () => {
  const appCssPath = path.join(import.meta.url, '../../src/ui/app.css');
  const content = fs.readFileSync(new URL(appCssPath, import.meta.url), 'utf-8');

  // Check that has-tabs rule exists with calc and safe-area-inset-bottom
  assert.match(
    content,
    /\.has-tabs\s*\{[^}]*calc\(56px\s*\+\s*env\(safe-area-inset-bottom\)/s,
    'has-tabs rule must contain calc(56px + env(safe-area-inset-bottom))'
  );
});

// ---------------------------------------------------------------------------
// F1 / F12 (2026-11-29 audit): the one primary of a session screen rides
// the bottom of the viewport instead of the bottom of the document, and on
// a tabbed screen (Redo setup) it sits above the fixed tab bar.
// ---------------------------------------------------------------------------

function appCss() {
  const appCssPath = path.join(import.meta.url, '../../src/ui/app.css');
  return fs.readFileSync(new URL(appCssPath, import.meta.url), 'utf-8');
}

function rule(css, selector) {
  const match = css.match(new RegExp(`${selector.replace(/[.#]/g, '\\$&')}\\s*\\{([^}]+)\\}`));
  assert.ok(match, `${selector} rule should exist in app.css`);
  return match[1];
}

test('app.css: .card-primary is a sticky ground band with a hairline and the safe area', () => {
  const block = rule(appCss(), '.card-primary');
  assert.match(block, /position: sticky/);
  assert.match(block, /bottom: 0/);
  assert.match(block, /background: var\(--ground\)/);
  assert.match(block, /border-top: 1px solid var\(--border\)/);
  assert.match(block, /env\(safe-area-inset-bottom\)/);
});

test('app.css: on a tabbed screen the sticky band clears the tab bar', () => {
  const block = rule(appCss(), '#app.has-tabs .card-primary');
  assert.match(block, /bottom: calc\(56px \+ env\(safe-area-inset-bottom\)\)/);
});

test('app.css: a set row wraps its stepper inside its own box and keeps clear of the band', () => {
  const css = appCss();
  assert.match(rule(css, '.lift-card .row'), /flex-wrap: wrap/);
  assert.match(rule(css, '.lift-card .row'), /scroll-margin-bottom/);
  assert.match(rule(css, '.lift-card .stepper'), /flex: 0 0 100%/);
});

test('app.css: .btn-secondary is the outline family, never the accent (F5)', () => {
  const block = rule(appCss(), '.btn-secondary');
  assert.match(block, /background: var\(--surface-2\)/);
  assert.match(block, /border: 1px solid var\(--border-strong\)/);
  assert.match(block, /color: var\(--text\)/);
  assert.ok(!/var\(--accent\)/.test(block), 'a quiet control carries no accent');
});

test('app.css: a row that is a button resets the UA chrome and fills the column (F6)', () => {
  const block = rule(appCss(), 'button.row');
  assert.match(block, /appearance: none/);
  assert.match(block, /width: 100%/);
  assert.match(block, /text-align: left/);
});
