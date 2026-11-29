import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';

test('app.css: .week-strip rule includes overscroll-behavior-x: contain', () => {
  const cssPath = path.join(import.meta.dirname, '../src/ui/app.css');
  const css = fs.readFileSync(cssPath, 'utf8');

  // Find the .week-strip rule block
  const weekStripMatch = css.match(/\.week-strip\s*\{([^}]+)\}/);
  assert.ok(weekStripMatch, '.week-strip rule should exist in app.css');

  const ruleBlock = weekStripMatch[1];
  assert.ok(
    ruleBlock.includes('overscroll-behavior-x: contain'),
    '.week-strip rule should include overscroll-behavior-x: contain'
  );
});
