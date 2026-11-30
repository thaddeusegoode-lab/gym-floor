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

// ---------------------------------------------------------------------------
// Tap feedback + motion (nav/feedback pass). iOS only honors `:active`
// once a touch listener exists anywhere on the page, so app.js registers a
// no-op `touchstart`; app.css carries the shared tap-feedback block, the
// check-pop/screen-in keyframes, and a prefers-reduced-motion carve-out
// that explicitly turns the motion-bearing ones off (color stays).
// ---------------------------------------------------------------------------

// Extracts the full `@media (prefers-reduced-motion: reduce) { ... }`
// block by brace-counting, so it works regardless of what else shares the
// file or how many rules the block itself contains.
function reducedMotionBlock(css) {
  const start = css.indexOf('@media (prefers-reduced-motion: reduce)');
  assert.notEqual(start, -1, 'expected a prefers-reduced-motion media block');
  const braceStart = css.indexOf('{', start);
  let depth = 0;
  for (let i = braceStart; i < css.length; i++) {
    if (css[i] === '{') depth++;
    if (css[i] === '}') {
      depth--;
      if (depth === 0) return css.slice(start, i + 1);
    }
  }
  throw new Error('unterminated prefers-reduced-motion block');
}

test('app.css: tap feedback, check-pop/screen-in keyframes, and a reduced-motion carve-out', () => {
  const css = src('src/ui/app.css') + src('src/ui/tokens.css');
  assert.ok(css.includes('touch-action: manipulation'));
  assert.ok(css.includes('check-pop'));
  assert.ok(css.includes('screen-in'));

  const block = reducedMotionBlock(css);
  assert.ok(block.includes('check-pop'), 'the reduced-motion block should address check-pop');
});

test('app.js registers a no-op touchstart listener so iOS honors :active styles', () => {
  const app = src('src/ui/app.js');
  assert.ok(/addEventListener\(\s*'touchstart'/.test(app));
});

test('version.js and sw.js are both bumped to 1.3.0', () => {
  assert.ok(src('src/version.js').includes('1.3.0'));
  assert.ok(src('sw.js').includes('1.3.0'));
});
