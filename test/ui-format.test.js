// Formatting the app states once, in one shape, everywhere it appears:
// units, separators, casing, headings. Impeccable findings 15, 20, 23, 24,
// 25, 37 (2026-11-29).

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { defaultState } from '../src/schema.js';
import { ensureWeek } from '../src/week.js';
import { startSession } from '../src/session.js';
import { renderLiftCard } from '../src/ui/lift.js';
import { renderMaxes } from '../src/ui/maxes.js';
import { renderHome } from '../src/ui/home.js';
import { renderEditWeek } from '../src/ui/editweek.js';
import { renderHistory } from '../src/ui/history.js';
import { renderSession } from '../src/ui/session.js';
import { capitalize, plural } from '../src/ui/text.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function liveState(now = Date.now()) {
  let state = defaultState(new Date(now));
  state = ensureWeek(state, new Date(now));
  return startSession(state, 3, now);
}

test('capitalize: lifts the first character and leaves the rest alone', () => {
  assert.equal(capitalize('barbell'), 'Barbell');
  assert.equal(capitalize('Bodyweight'), 'Bodyweight');
  assert.equal(capitalize(''), '');
});

test('plural: 1 set, 0 sets, 2 sets', () => {
  assert.equal(plural(1, 'set'), 'set');
  assert.equal(plural(0, 'set'), 'sets');
  assert.equal(plural(2, 'set'), 'sets');
});

// Finding 20: equipment is stored lowercase and was rendered raw, while
// cardio capitalised its machine names one tap away.
test('lift card: equipment is capitalised, like the machine names are', () => {
  const now = Date.now();
  const state = liveState(now);
  const html = renderLiftCard(state, state.live.cards[0], { now });
  assert.ok(html.includes('Chest · Barbell'), 'expected "Chest · Barbell"');
  assert.ok(!html.includes('· barbell'), 'no raw lowercase equipment');
});

test('superset card: both halves capitalise their equipment', () => {
  const now = Date.now();
  const state = liveState(now);
  const html = renderLiftCard(state, state.live.cards[3], { now });
  const tag = /<div class="card-tag">([^<]*)<\/div>/.exec(html);
  assert.ok(tag, 'expected a tag line');
  assert.ok(!/· [a-z]/.test(tag[1]), `equipment should be capitalised: ${tag[1]}`);
});

// Finding 24: a stray space in the one place the unit matters.
test('maxes: a per-hand max reads "80 lb/hand", with no space before the slash', () => {
  const html = renderMaxes(defaultState(), {});
  assert.ok(html.includes('lb/hand'));
  assert.ok(!html.includes('lb /hand'));
});

// Finding 15: no <h1> existed -- every screen started at <h2>.
test('every screen has exactly one h1 and no h2 above it', () => {
  const now = Date.now();
  const live = liveState(now);
  const screens = {
    home: renderHome(ensureWeek(defaultState(), new Date(now))),
    maxes: renderMaxes(defaultState(), {}),
    editweek: renderEditWeek(ensureWeek(defaultState(), new Date(now)), {}),
    history: renderHistory(defaultState(), {}),
    'session (lift)': renderSession(live, {}),
    'session (cardio)': renderSession({ ...live, live: { ...live.live, cardIndex: 4 } }, {}),
    'session (done)': renderSession(
      { ...live, live: { ...live.live, cardIndex: live.live.cards.length } },
      {}
    ),
  };

  for (const [name, html] of Object.entries(screens)) {
    const h1s = (html.match(/<h1[\s>]/g) || []).length;
    assert.equal(h1s, 1, `${name} should have exactly one h1, found ${h1s}`);
    const firstH1 = html.indexOf('<h1');
    const firstH2 = html.indexOf('<h2');
    if (firstH2 !== -1) {
      assert.ok(firstH2 > firstH1, `${name} has an h2 before its h1`);
    }
  }
});

test('the max sheet nests its title under the screen h1 as an h2', () => {
  const state = {
    ...defaultState(),
    ui: { maxes: { sheet: 'barbell-bench-press', mode: 'one', value: 205, reps: 5, weight: 180 } },
  };
  const html = renderMaxes(state, {});
  assert.equal((html.match(/<h1[\s>]/g) || []).length, 1);
  assert.ok(html.includes('<h2 id="sheet-title"'));
  assert.ok(!html.includes('<h3'), 'no heading level is skipped');
});

// Finding 37: the disclosure marker was a literal " +" appended to the text.
test('how-to: the disclosure marker is a drawn chevron, not a text glyph', () => {
  const now = Date.now();
  const state = liveState(now);
  const html = renderLiftCard(state, state.live.cards[0], { now });
  assert.ok(html.includes('How to do it<svg class="chev"'));
  assert.ok(!html.includes('How to do it +'));

  const css = readFileSync(path.join(__dirname, '../src/ui/app.css'), 'utf8');
  assert.ok(!/\.howto\s*(\[open\]\s*)?summary::after/.test(css), 'no ::after marker left');
  assert.ok(/\.howto\[open\]\s*\.chev\s*\{[^}]*rotate\(180deg\)/.test(css));
});

// One of the two was shipping synthetic bold: only Barlow 400 and 500 are
// loaded, and five rules asked the body face for 600 (finding 29).
test('no --font-body rule asks for a weight the app does not load', () => {
  const css = readFileSync(path.join(__dirname, '../src/ui/app.css'), 'utf8');
  const tokens = readFileSync(path.join(__dirname, '../src/ui/tokens.css'), 'utf8');

  const loaded = new Set();
  for (const [, family, weight] of tokens.matchAll(
    /@font-face\s*\{[^}]*font-family:\s*"([^"]+)"[^}]*font-weight:\s*(\d+)/g
  )) {
    loaded.add(`${family}|${weight}`);
  }
  assert.ok(loaded.has('Barlow|400') && loaded.has('Barlow|500'));
  assert.ok(!loaded.has('Barlow|600'), 'if Barlow 600 ships, this guard can relax');

  for (const block of css.split('}')) {
    if (!block.includes('--font-body')) continue;
    const weight = /font-weight:\s*(\d+)/.exec(block);
    if (!weight) continue;
    assert.ok(
      Number(weight[1]) <= 500,
      `a --font-body rule asks for ${weight[1]}, which would render synthetic:\n${block.trim()}`
    );
  }
});

test('no UI module hand-rolls its own capitalize', () => {
  const dir = path.join(__dirname, '../src/ui');
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.js') || name === 'text.js') continue;
    const src = readFileSync(path.join(dir, name), 'utf8');
    assert.ok(
      !/charAt\(0\)\.toUpperCase\(\)/.test(src),
      `${name} should use capitalize() from text.js`
    );
  }
});
