import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { LIFTS, CORE } from '../src/program.js';
import { renderFigure, figureImgHtml } from '../src/ui/figure.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');

// ---------------------------------------------------------------------------
// Finding 8: the pause toggle was a <div class="figure"> with a click
// handler -- not focusable, no role, no state.
// ---------------------------------------------------------------------------

test('renderFigure: the figure is a button carrying its pressed state and a name', () => {
  const html = renderFigure({ figureId: '0003', alt: 'Barbell Bench Press' });
  assert.match(html, /<button type="button" class="figure"/);
  assert.ok(html.includes('aria-pressed="false"'));
  assert.ok(html.includes('aria-label="Pause animation"'));
});

test('renderFigure: paused reports aria-pressed="true" and keeps the Paused overlay', () => {
  const html = renderFigure({ figureId: '0003', alt: 'Barbell Bench Press', paused: true });
  assert.ok(html.includes('aria-pressed="true"'));
  assert.ok(html.includes('class="paused">Paused<'));
});

// ---------------------------------------------------------------------------
// Finding 19: the looping WebP is the largest moving thing in the app and
// the reduced-motion block could not touch it -- CSS cannot stop an
// animated image, only a different source can.
// ---------------------------------------------------------------------------

test('figureImgHtml: serves the still first frame under prefers-reduced-motion', () => {
  const html = figureImgHtml('0060', 'Barbell Skull Crusher');
  assert.ok(html.includes('<picture>'));
  assert.ok(
    html.includes('<source media="(prefers-reduced-motion: reduce)" srcset="./assets/fig/0060-still.webp">'),
    `expected a reduced-motion still source, got: ${html}`
  );
  assert.ok(html.includes('<img src="./assets/fig/0060.webp"'), 'the animation stays the default source');
});

test('figureImgHtml: paused serves the still outright, with no animated source', () => {
  const html = figureImgHtml('0060', 'Barbell Skull Crusher', { paused: true });
  assert.ok(html.includes('<img src="./assets/fig/0060-still.webp"'));
  assert.ok(!html.includes('<picture>'), 'paused must not leave an animated source in the markup');
  assert.ok(!html.includes('0060.webp"'), 'paused must not reference the animation at all');
});

test('renderFigure: a superset figure still carries both A/B pill halves', () => {
  const html = renderFigure({
    figureId: '0060',
    alt: 'B',
    pill: { a: 'Cable Triceps Pushdown', b: 'Barbell Skull Crusher', active: 'b' },
  });
  assert.ok(html.includes('<span>A Triceps Pushdown</span>'));
  assert.ok(html.includes('<span class="on">B Skull Crusher</span>'));
});

// ---------------------------------------------------------------------------
// Every figure the program can show needs its still on disk, or Pause and
// reduced motion both render a broken image.
// ---------------------------------------------------------------------------

test('every program figure ships both an animation and a still', () => {
  const ids = new Set();
  for (const entry of Object.values(LIFTS)) ids.add(entry.figure);
  for (const entry of Object.values(CORE)) ids.add(entry.figure);
  assert.ok(ids.size > 0);

  for (const id of ids) {
    assert.ok(
      existsSync(path.join(root, 'assets/fig', `${id}.webp`)),
      `missing animation: assets/fig/${id}.webp`
    );
    assert.ok(
      existsSync(path.join(root, 'assets/fig', `${id}-still.webp`)),
      `missing still: assets/fig/${id}-still.webp (run node scripts/make-stills.mjs)`
    );
  }
});
