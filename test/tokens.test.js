// Palette guard. The Gym Floor palette is read at arm's length under gym
// lighting, so every text/background pair it actually puts on screen has a
// contrast floor, and `--accent` is deliberately *below* the text floor --
// it fills and strokes, and `--accent-soft` carries the words. These
// assertions are computed from src/ui/tokens.css itself, so a token edit
// that breaks a pair fails here rather than on the gym floor.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const css = readFileSync(path.join(__dirname, '../src/ui/tokens.css'), 'utf8');

const TOKENS = {};
for (const [, name, value] of css.matchAll(/^\s*--([a-z0-9-]+):\s*([^;]+);/gim)) {
  TOKENS[name] = value.trim();
}

function parseColor(input) {
  const value = String(input).trim();
  const hex = /^#([0-9a-f]{6})$/i.exec(value);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
  }
  const rgba = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+))?\s*\)$/i.exec(value);
  if (rgba) {
    return [Number(rgba[1]), Number(rgba[2]), Number(rgba[3]), rgba[4] === undefined ? 1 : Number(rgba[4])];
  }
  throw new Error(`cannot parse color: ${input}`);
}

function token(name) {
  assert.ok(name in TOKENS, `tokens.css should define --${name}`);
  return parseColor(TOKENS[name]);
}

// Source-over composite of a translucent fill onto an opaque background.
function over(fill, base) {
  const alpha = fill[3];
  return [0, 1, 2].map((i) => fill[i] * alpha + base[i] * (1 - alpha)).concat(1);
}

// CSS filter shorthands interpolate in sRGB, so brightness() is a plain
// per-channel multiply -- which is how .figure img's brightness(.72) lands.
function brightness(color, k) {
  return [0, 1, 2].map((i) => Math.min(255, color[i] * k)).concat(color[3]);
}

function luminance([r, g, b]) {
  const channel = (v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrast(a, b) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

const TEXT = 4.5;
const NON_TEXT = 3;

const PAIRS = [
  ['text', 'ground', TEXT],
  ['text', 'surface', TEXT],
  ['text', 'surface-2', TEXT],
  ['muted', 'ground', TEXT],
  ['muted', 'surface', TEXT],
  ['muted', 'surface-2', TEXT],
  ['accent-soft', 'ground', TEXT],
  ['accent-soft', 'surface', TEXT],
  ['text-on-accent', 'accent', TEXT],
  ['ground', 'done', TEXT],
  ['rest', 'ground', TEXT],
  ['rest', 'surface', TEXT],
  ['done', 'ground', NON_TEXT],
  ['done', 'surface', NON_TEXT],
  ['border-strong', 'ground', NON_TEXT],
  ['border-strong', 'surface', NON_TEXT],
  ['accent', 'ground', NON_TEXT],
  ['accent', 'surface', NON_TEXT],
];

for (const [fg, bg, floor] of PAIRS) {
  test(`tokens: --${fg} on --${bg} meets ${floor}:1`, () => {
    const ratio = contrast(token(fg), token(bg));
    assert.ok(ratio >= floor, `--${fg} on --${bg} is ${ratio.toFixed(2)}:1, needs ${floor}:1`);
  });
}

test('tokens: --accent-soft on the earned chip\'s own wash meets 4.5:1', () => {
  const ratio = contrast(token('accent-soft'), token('accent-wash'));
  assert.ok(ratio >= TEXT, `${ratio.toFixed(2)}:1`);
});

test('tokens: --rest on its own 22% fill over --surface meets 4.5:1', () => {
  const ratio = contrast(token('rest'), over(token('rest-wash'), token('surface')));
  assert.ok(ratio >= TEXT, `${ratio.toFixed(2)}:1`);
});

test('tokens: --text stays readable through the 22% done flash', () => {
  const ratio = contrast(token('text'), over(token('done-wash'), token('surface')));
  assert.ok(ratio >= TEXT, `${ratio.toFixed(2)}:1`);
});

test('tokens: --accent is deliberately below the text floor (fills and strokes only)', () => {
  assert.ok(
    contrast(token('accent'), token('surface')) < TEXT,
    'if --accent ever clears 4.5:1 on --surface the accent split can be revisited'
  );
});

// The figure WebPs ship on near-white paper (#E3E4EA-#FAFAFC). Undimmed that
// is 18:1 against the ground and the harshest surface in the app; .figure img
// multiplies it down. These bound the dim: light enough that the target
// muscle still reads, dark enough that the panel stops shouting.
test('figure: brightness(.72) lands the paper between 6:1 and 10:1 of the ground', () => {
  for (const paper of ['#E3E4EA', '#FAFAFC']) {
    const ratio = contrast(brightness(parseColor(paper), 0.72), token('ground'));
    assert.ok(ratio > 6 && ratio < 10, `${paper} dims to ${ratio.toFixed(2)}:1 against the ground`);
  }
});

test('figure: the dimmed muscle red still reads 3:1 against the dimmed paper', () => {
  const paper = brightness(parseColor('#FAFAFC'), 0.72);
  const muscle = brightness(parseColor('#F2384F'), 0.72);
  const ratio = contrast(muscle, paper);
  assert.ok(ratio >= NON_TEXT, `${ratio.toFixed(2)}:1`);
});

test('figure: the Paused label stays legible over the dimmed figure', () => {
  const paper = brightness(parseColor('#FAFAFC'), 0.72);
  const ratio = contrast(token('text'), over(token('scrim'), paper));
  assert.ok(ratio >= TEXT, `${ratio.toFixed(2)}:1`);
});

test('figure: the A/B pill plate keeps both halves legible over the figure', () => {
  const paper = brightness(parseColor('#FAFAFC'), 0.72);
  const plate = over(token('plate'), paper);
  assert.ok(contrast(token('muted'), plate) >= TEXT, 'inactive half');
  assert.ok(contrast(token('text-on-accent'), over(token('accent'), plate)) >= TEXT, 'active half');
});

test('tokens: app.css declares no literal colours -- only tokens', () => {
  const file = '../src/ui/app.css';
  // Comments may name a colour they do not set (the figure WebPs' paper).
  const text = readFileSync(path.join(__dirname, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const literals = text.match(/#[0-9A-Fa-f]{3,8}\b|\brgba?\(/g) || [];
  assert.deepEqual(literals, [], `${file} should name colours through tokens, found ${literals.join(', ')}`);
});
