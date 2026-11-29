// The motion table, as shipped. Impeccable findings 17 and 38 (2026-11-29)
// closed the two rows that had no entry and no guard; these assertions keep
// the table and the stylesheet from drifting apart.
//
// Source-level, because app.js boots on import in a browser and app.css is
// the only place the durations live.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const css = readFileSync(path.join(__dirname, '../src/ui/app.css'), 'utf8');
const appJs = readFileSync(path.join(__dirname, '../src/ui/app.js'), 'utf8');

// Everything inside @media (prefers-reduced-motion: reduce) { ... }.
function reducedMotionBlock(source) {
  const start = source.indexOf('@media (prefers-reduced-motion: reduce)');
  assert.notEqual(start, -1, 'the reduced-motion block must exist');
  let depth = 0;
  for (let i = source.indexOf('{', start); i < source.length; i++) {
    if (source[i] === '{') depth++;
    if (source[i] === '}') {
      depth--;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error('unbalanced braces in the reduced-motion block');
}

const reduced = reducedMotionBlock(css);
const normal = css.replace(reduced, '');

test('motion: the durations are the ones the table names', () => {
  const pairs = [
    [/transition: transform 120ms ease, opacity 120ms ease, background-color 120ms ease;/, 'tap feedback 120ms'],
    [/animation: screen-in 180ms ease;/, 'screen entrance 180ms'],
    [/animation: card-in 140ms ease;/, 'card advance 140ms'],
    [/animation: check-pop 260ms ease-out;/, 'check pop 260ms'],
    [/animation: row-flash 500ms ease-out;/, 'row flash 500ms'],
    [/transition: transform 0\.25s ease;/, 'sheet slide 250ms'],
    [/transition: opacity 0\.25s ease;/, 'backdrop fade 250ms'],
    [/transition: width 1s linear;/, 'rest fill 1s linear'],
  ];
  for (const [pattern, label] of pairs) {
    assert.match(normal, pattern, `expected ${label}`);
  }
});

test('motion: every @keyframes is actually used', () => {
  for (const [, name] of css.matchAll(/@keyframes\s+([\w-]+)/g)) {
    const uses = (css.match(new RegExp(`animation:\\s*${name}\\b`, 'g')) || []).length;
    assert.ok(uses > 0, `@keyframes ${name} is never used`);
  }
});

// ---------------------------------------------------------------------------
// Finding 17: the card advance plays on live.cardIndex, not on the screen
// name -- otherwise a state re-render (checking a set) would replay it.
// ---------------------------------------------------------------------------

test('motion: the card fade is keyed on the card index, not the screen', () => {
  assert.match(appJs, /live\.cardIndex/, 'the key comes from the live session');
  assert.match(appJs, /isNewCard\s*=\s*!isNewScreen/, 'a navigation plays screen-in, not card-in');
  assert.match(appJs, /isNewScreen \? ' enter' : isNewCard \? ' card-in' : ''/);
});

// ---------------------------------------------------------------------------
// Reduced motion: movement goes, meaning stays.
// ---------------------------------------------------------------------------

test('motion: reduced motion drops every transform, filter and spatial animation', () => {
  assert.match(reduced, /transform: none;/);
  assert.match(reduced, /filter: none;/);
  for (const selector of ['.screen-enter.enter', '.screen-enter.card-in', '.lift-card .check.pop']) {
    assert.ok(reduced.includes(selector), `${selector} should be in the reduced-motion block`);
  }
  assert.match(reduced, /animation: none;/);
});

test('motion: finding 38 -- the rest fill is guarded, the one animation that ran continuously', () => {
  const restRule = /\.lift-card \.rest-fill \{[^}]*transition: none;[^}]*\}/;
  assert.match(reduced, restRule, 'the 1s rest sweep must not survive the guard');
});

test('motion: the chevron and the tab icon stop transitioning too', () => {
  assert.ok(reduced.includes('.howto .chev'));
  assert.ok(reduced.includes('.tab-icon svg'));
});

test('motion: the green row flash is deliberately kept -- it carries no movement', () => {
  const rules = reduced.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(
    !rules.includes('row-flash') && !rules.includes('.row.flash'),
    'row-flash is colour only, and reduced motion means fewer animations, not no feedback'
  );
  assert.match(normal, /animation: row-flash 500ms ease-out;/);
});

test('motion: the figure is stopped by a source swap, since CSS cannot pause an animated WebP', () => {
  const figure = readFileSync(path.join(__dirname, '../src/ui/figure.js'), 'utf8');
  assert.match(figure, /media="\(prefers-reduced-motion: reduce\)"/);
  assert.ok(reduced.includes('animation-play-state: paused'), 'stated for CSS-animated sources too');
});
