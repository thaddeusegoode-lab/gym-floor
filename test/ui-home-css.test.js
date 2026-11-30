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

test('app.css: both scroll strips reserve their leading gutter against mandatory snap', () => {
  const cssPath = path.join(import.meta.dirname, '../src/ui/app.css');
  const css = fs.readFileSync(cssPath, 'utf8');

  // `scroll-snap-type: x mandatory` snaps to the scrollport's edge, not its
  // padding box, so a strip without scroll-padding rests with its first
  // card flush to the screen edge instead of on the 18px gutter.
  for (const selector of ['.week-strip', '.ex-strip']) {
    const match = css.match(new RegExp(`\\${selector}\\s*\\{([^}]+)\\}`));
    assert.ok(match, `${selector} rule should exist in app.css`);
    assert.ok(
      match[1].includes('scroll-snap-type: x mandatory'),
      `${selector} should snap`
    );
    assert.ok(
      match[1].includes('scroll-padding-left'),
      `${selector} should reserve its leading gutter with scroll-padding-left`
    );
  }
});

test('app.css: .figure rule caps height with 40vh to prevent band overlap', () => {
  const cssPath = path.join(import.meta.dirname, '../src/ui/app.css');
  const css = fs.readFileSync(cssPath, 'utf8');

  // On short viewports, tall figures must be capped so the sticky primary
  // band does not cover controls directly above it. The cap uses 40vh as the
  // shared constraint across figure, clock-well, and figure-wrap.
  const figureMatch = css.match(/\.figure\s*\{([^}]+)\}/);
  assert.ok(figureMatch, '.figure rule should exist in app.css');

  const ruleBlock = figureMatch[1];
  assert.ok(
    ruleBlock.includes('40vh'),
    '.figure rule should include max-height with 40vh'
  );
});
