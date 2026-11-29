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
