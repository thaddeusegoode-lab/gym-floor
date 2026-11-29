import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');

test('package is ESM with a test script', () => {
  const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.type, 'module');
  assert.equal(pkg.scripts.test, 'node --test');
});

test('fonts present', () => {
  const fonts = [
    'assets/fonts/barlow-condensed-600.woff2',
    'assets/fonts/barlow-condensed-700.woff2',
    'assets/fonts/barlow-400.woff2',
    'assets/fonts/barlow-500.woff2',
  ];
  for (const font of fonts) {
    assert.ok(existsSync(path.join(root, font)), `missing ${font}`);
  }
});

// ---------------------------------------------------------------------------
// One visibilitychange listener, in the app shell (finding 9). ensureWeek /
// reconcileLive used to run only at boot, so an installed app left open
// across midnight Sunday never reset the week and never closed a stale
// session. Driving an actual visibility change needs a browser, so this
// pins the wiring: exactly one listener, and it lives in app.js.
// ---------------------------------------------------------------------------

function src(file) {
  return readFileSync(path.join(root, file), 'utf8');
}

const VISIBILITY_LISTENER = /addEventListener\(\s*'visibilitychange'/g;

test('app.js owns the single visibilitychange listener', () => {
  const app = src('src/ui/app.js');
  const matches = app.match(VISIBILITY_LISTENER) || [];
  assert.equal(matches.length, 1, 'app.js should register exactly one visibilitychange listener');
  assert.ok(
    /reconcileLive\(ensureWeek\(/.test(app),
    'the visibility handler should re-run ensureWeek then reconcileLive'
  );
});

test('no screen module registers its own visibilitychange listener', () => {
  for (const file of ['src/ui/lift.js', 'src/ui/cardio.js', 'src/ui/session.js']) {
    assert.equal((src(file).match(VISIBILITY_LISTENER) || []).length, 0, file);
  }
});

test('app.js imports cleanly in Node (no DOM access at import time)', async () => {
  await assert.doesNotReject(() => import('../src/ui/app.js'));
});
