import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { VERSION } from '../src/version.js';
import { PAIRINGS, LIFTS, CORE } from '../src/program.js';
import { defaultState } from '../src/schema.js';
import { warmUrls } from '../src/warm.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');

// --- manifest.webmanifest -------------------------------------------------

test('manifest.webmanifest parses with the required fields', () => {
  const manifest = JSON.parse(readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.name, 'Gym Floor');
  assert.equal(manifest.short_name, 'Gym Floor');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.orientation, 'portrait');
  assert.equal(manifest.background_color, '#11161C');
  assert.equal(manifest.theme_color, '#11161C');
  assert.equal(manifest.icons.length, 2);
});

test('manifest.webmanifest icons are the 192 and 512 PNGs', () => {
  const manifest = JSON.parse(readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
  const icon192 = manifest.icons.find((icon) => icon.sizes === '192x192');
  const icon512 = manifest.icons.find((icon) => icon.sizes === '512x512');
  assert.ok(icon192, 'expected a 192x192 icon entry');
  assert.equal(icon192.src, './assets/icons/icon-192.png');
  assert.equal(icon192.type, 'image/png');
  assert.ok(icon512, 'expected a 512x512 icon entry');
  assert.equal(icon512.src, './assets/icons/icon-512.png');
  assert.equal(icon512.type, 'image/png');
  assert.equal(icon512.purpose, 'any maskable');
});

// --- sw.js -----------------------------------------------------------------

test('sw.js is stamped with the real VERSION and no leftover placeholders', () => {
  const sw = readFileSync(path.join(root, 'sw.js'), 'utf8');
  assert.ok(
    sw.includes(`gym-floor-${VERSION}`),
    `expected sw.js to contain the literal cache name "gym-floor-${VERSION}"`
  );
  assert.ok(!sw.includes('__VERSION__'), 'sw.js should not contain the __VERSION__ placeholder');
  assert.ok(!sw.includes('__PRECACHE__'), 'sw.js should not contain the __PRECACHE__ placeholder');
});

test('every PRECACHE entry in sw.js exists on disk', () => {
  const sw = readFileSync(path.join(root, 'sw.js'), 'utf8');
  const match = sw.match(/const PRECACHE = (\[[^\]]*\]);/);
  assert.ok(match, 'expected to find a PRECACHE array literal in sw.js');
  const precache = JSON.parse(match[1]);
  assert.ok(precache.length > 0, 'PRECACHE should not be empty');
  for (const entry of precache) {
    if (entry === './') {
      continue;
    }
    const relPath = entry.replace(/^\.\//, '');
    assert.ok(existsSync(path.join(root, relPath)), `missing precache file: ${entry}`);
  }
});

test('PRECACHE does not include figure assets', () => {
  const sw = readFileSync(path.join(root, 'sw.js'), 'utf8');
  const match = sw.match(/const PRECACHE = (\[[^\]]*\]);/);
  const precache = JSON.parse(match[1]);
  assert.ok(
    precache.every((entry) => !entry.includes('/assets/fig/')),
    'figures should be warmed, not precached'
  );
});

// --- icons -------------------------------------------------------------

function pngSignature(filePath) {
  const buf = readFileSync(filePath);
  return buf.subarray(0, 8);
}

test('icon PNGs exist and are larger than 1 KB', () => {
  for (const name of ['icon-192.png', 'icon-512.png', 'apple-touch-icon.png']) {
    const filePath = path.join(root, 'assets/icons', name);
    assert.ok(existsSync(filePath), `missing icon: ${name}`);
    const size = statSync(filePath).size;
    assert.ok(size > 1024, `expected ${name} to be larger than 1 KB, got ${size} bytes`);
  }
});

test('icon-512.png begins with the PNG signature', () => {
  const sig = pngSignature(path.join(root, 'assets/icons/icon-512.png'));
  const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.ok(sig.equals(pngMagic), 'icon-512.png does not start with the PNG signature bytes');
});

// --- warmUrls ----------------------------------------------------------

test('warmUrls: includes at least one URL per lift in the current week pairings', () => {
  const state = defaultState(new Date(2026, 10, 27));
  const urls = warmUrls(state);

  const expectedFigures = new Set();
  for (const slot of state.week.slots) {
    const pairing = PAIRINGS.find((p) => p.id === slot.pairingId);
    for (const { exerciseId } of pairing.lifts) {
      const figure = LIFTS[exerciseId].figure;
      expectedFigures.add(figure);
    }
  }

  for (const figure of expectedFigures) {
    assert.ok(
      urls.includes(`./assets/fig/${figure}.webp`),
      `expected warmUrls to include the figure for ${figure}`
    );
  }
});

test('warmUrls: includes a core figure', () => {
  const state = defaultState(new Date(2026, 10, 27));
  const urls = warmUrls(state);
  const coreFigures = Object.values(CORE).map((entry) => `./assets/fig/${entry.figure}.webp`);
  assert.ok(
    coreFigures.some((url) => urls.includes(url)),
    'expected warmUrls to include at least one core figure'
  );
});

test('warmUrls: no duplicates', () => {
  const state = defaultState(new Date(2026, 10, 27));
  const urls = warmUrls(state);
  assert.equal(urls.length, new Set(urls).size);
});

test('warmUrls: every URL starts with ./assets/fig/', () => {
  const state = defaultState(new Date(2026, 10, 27));
  const urls = warmUrls(state);
  assert.ok(urls.length > 0);
  for (const url of urls) {
    assert.ok(url.startsWith('./assets/fig/'), `unexpected URL shape: ${url}`);
  }
});

// --- cacheable helper and guards on cache.put -----

test('sw.js: cacheable helper exists and guards all cache.put calls', () => {
  const sw = readFileSync(path.join(root, 'sw.js'), 'utf8');
  const lines = sw.split('\n');

  // Assert cacheable function is defined
  assert.ok(
    sw.includes('function cacheable(response)'),
    'expected sw.js to define function cacheable(response)'
  );

  // Count cache.put occurrences
  const cacheableCount = sw.match(/function cacheable\(/g).length;
  assert.equal(cacheableCount, 1, 'expected exactly one cacheable function definition');

  const putOccurrences = sw.match(/cache\.put\(/g);
  assert.ok(putOccurrences, 'expected at least one cache.put call');
  assert.ok(putOccurrences.length >= 2, `expected at least 2 cache.put calls, found ${putOccurrences.length}`);

  // For each cache.put occurrence, check that it's inside a cacheable guard
  // by verifying that within the previous 3 lines, cacheable( appears
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].includes('cache.put(')) {
      let found = false;
      // Check previous 3 lines for cacheable guard
      for (let j = Math.max(0, i - 3); j < i; j++) {
        if (lines[j].includes('cacheable(')) {
          found = true;
          break;
        }
      }
      assert.ok(
        found,
        `line ${i + 1} has cache.put( but no cacheable( guard in previous 3 lines: ${lines[i]}`
      );
    }
  }
});
