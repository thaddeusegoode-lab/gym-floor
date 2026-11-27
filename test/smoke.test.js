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
