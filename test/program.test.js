import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createHash } from 'node:crypto';

import { PCT } from '../src/percent.js';
import {
  PROGRAM_VERSION,
  PAIRINGS,
  PAIRING_IDS,
  LIFTS,
  CORE,
  CORE_POOL,
  CARDIO,
  DEFAULT_WEEK,
} from '../src/program.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');

test('PROGRAM_VERSION is an int starting at 1', () => {
  assert.equal(typeof PROGRAM_VERSION, 'number');
  assert.equal(Number.isInteger(PROGRAM_VERSION), true);
  assert.equal(PROGRAM_VERSION, 1);
});

test('PAIRING_IDS lists the 15 pairings in mockup order, matching PAIRINGS', () => {
  assert.equal(PAIRING_IDS.length, 15);
  assert.deepEqual(PAIRING_IDS, PAIRINGS.map((p) => p.id));
});

test('there are exactly 15 pairings, each with 5 lifts and a groups pair', () => {
  assert.equal(PAIRINGS.length, 15);
  for (const pairing of PAIRINGS) {
    assert.equal(pairing.lifts.length, 5, `${pairing.id} should have 5 lifts`);
    assert.equal(pairing.groups.length, 2, `${pairing.id} should have 2 groups`);
  }
});

test('every exerciseId in every pairing exists in LIFTS', () => {
  for (const pairing of PAIRINGS) {
    for (const lift of pairing.lifts) {
      assert.ok(
        LIFTS[lift.exerciseId],
        `${pairing.id}: ${lift.exerciseId} missing from LIFTS`
      );
    }
  }
});

test('every reps value in every pairing is a key of PCT', () => {
  for (const pairing of PAIRINGS) {
    for (const lift of pairing.lifts) {
      assert.ok(
        lift.reps in PCT,
        `${pairing.id}: ${lift.exerciseId} reps ${lift.reps} is not a PCT key`
      );
    }
  }
});

test('every lift step is 5 or 10', () => {
  for (const [slug, lift] of Object.entries(LIFTS)) {
    assert.ok([5, 10].includes(lift.step), `${slug} has invalid step ${lift.step}`);
  }
});

test('every estimate.base is null, or a slug in LIFTS whose own base is null (two-level only)', () => {
  for (const [slug, lift] of Object.entries(LIFTS)) {
    const { base } = lift.estimate;
    if (base === null) continue;
    assert.ok(LIFTS[base], `${slug}: base ${base} is not a known lift`);
    assert.equal(
      LIFTS[base].estimate.base,
      null,
      `${slug}: base ${base} is not a top-level anchor (two-level only)`
    );
  }
});

test('barbell-bench-press and barbell-back-squat are top-level anchors', () => {
  assert.equal(LIFTS['barbell-bench-press'].estimate.base, null);
  assert.equal(LIFTS['barbell-bench-press'].estimate.ratio, 1);
  assert.equal(LIFTS['barbell-back-squat'].estimate.base, null);
  assert.equal(LIFTS['barbell-back-squat'].estimate.ratio, 1);
});

test('distinct lift slugs across all pairings is 45 or fewer', () => {
  const slugs = new Set();
  for (const pairing of PAIRINGS) {
    for (const lift of pairing.lifts) {
      slugs.add(lift.exerciseId);
    }
  }
  assert.ok(slugs.size <= 45, `expected <= 45 distinct slugs, got ${slugs.size}`);
});

test('CORE_POOL has exactly 9 entries, each referencing a CORE slug', () => {
  assert.equal(CORE_POOL.length, 9);
  for (const entry of CORE_POOL) {
    assert.ok(CORE[entry.exerciseId], `${entry.exerciseId} missing from CORE`);
    assert.ok(
      typeof entry.reps === 'number' || typeof entry.seconds === 'number',
      `${entry.exerciseId} needs reps or seconds`
    );
  }
});

test('CARDIO has minutes and a machines list', () => {
  assert.equal(CARDIO.minutes, 20);
  assert.deepEqual(CARDIO.machines, ['treadmill', 'bike', 'elliptical', 'stairs']);
});

test('DEFAULT_WEEK has 7 entries with 4 recommended', () => {
  assert.equal(DEFAULT_WEEK.length, 7);
  const recCount = DEFAULT_WEEK.filter((w) => w.tier === 'rec').length;
  assert.equal(recCount, 4);
  for (const week of DEFAULT_WEEK) {
    assert.ok(PAIRING_IDS.includes(week.pairingId), `${week.pairingId} is not a known pairing`);
    assert.ok(['rec', 'extra'].includes(week.tier));
  }
});

test('no two distinct figure ids referenced by LIFTS or CORE point to byte-identical files', () => {
  const figureIds = new Set();
  for (const lift of Object.values(LIFTS)) figureIds.add(lift.figure);
  for (const core of Object.values(CORE)) figureIds.add(core.figure);

  const hashToIds = new Map();
  for (const id of figureIds) {
    const filePath = path.join(root, 'assets', 'fig', `${id}.webp`);
    const hash = createHash('md5').update(readFileSync(filePath)).digest('hex');
    if (!hashToIds.has(hash)) hashToIds.set(hash, []);
    hashToIds.get(hash).push(id);
  }

  const duplicates = [...hashToIds.values()].filter((ids) => ids.length > 1);
  assert.deepEqual(
    duplicates,
    [],
    `distinct figure ids share identical animation files: ${JSON.stringify(duplicates)}`
  );
});

test('every dumbbell lift declares perHand as a boolean, and only dumbbell-overhead-triceps-extension is false', () => {
  const dumbbellLifts = Object.entries(LIFTS).filter(
    ([, lift]) => lift.equipment === 'dumbbell'
  );
  assert.ok(dumbbellLifts.length > 0, 'expected at least one dumbbell lift');

  const falseSlugs = [];
  for (const [slug, lift] of dumbbellLifts) {
    assert.equal(typeof lift.perHand, 'boolean', `${slug}.perHand should be a boolean`);
    if (lift.perHand === false) falseSlugs.push(slug);
  }

  assert.deepEqual(
    falseSlugs,
    ['dumbbell-overhead-triceps-extension'],
    'dumbbell lifts are per hand unless one dumbbell is held two-handed'
  );
});

test('every figure id used by LIFTS and CORE has a downloaded file and an exercises.json entry', () => {
  const exercisesPath = path.join(root, 'assets', 'exercises.json');
  const exercises = JSON.parse(readFileSync(exercisesPath, 'utf8'));

  const figureIds = new Set();
  for (const lift of Object.values(LIFTS)) figureIds.add(lift.figure);
  for (const core of Object.values(CORE)) figureIds.add(core.figure);

  assert.ok(figureIds.size > 0);
  for (const id of figureIds) {
    const filePath = path.join(root, 'assets', 'fig', `${id}.webp`);
    assert.ok(existsSync(filePath), `missing figure file for ${id}`);
    assert.ok(exercises[id], `missing exercises.json entry for ${id}`);
    assert.ok(exercises[id].name, `exercises.json entry for ${id} missing name`);
  }
});

// ---------------------------------------------------------------------------
// Per-lift minimum loadable weight (finding 8). Without one, a percentage
// of a small estimated max could prescribe a weight the equipment cannot
// hold -- barbell-skull-crusher came out at 35 lb on a 45 lb bar.
// ---------------------------------------------------------------------------

const MIN_BY_EQUIPMENT = {
  barbell: 45,
  'smith machine': 15,
  'ez bar': 20,
  dumbbell: 5,
  cable: 10,
  'selectorized machine': 10,
  'leg press': 45,
  'hack squat': 45,
};

test('every lift declares a numeric min that matches its equipment', () => {
  for (const [slug, lift] of Object.entries(LIFTS)) {
    assert.equal(typeof lift.min, 'number', `${slug} needs a numeric min`);
    assert.equal(
      lift.min,
      MIN_BY_EQUIPMENT[lift.equipment],
      `${slug} (${lift.equipment}) min should be ${MIN_BY_EQUIPMENT[lift.equipment]}`
    );
  }
});

test('every lift min is at least its step, so a nudge can never land below it', () => {
  for (const [slug, lift] of Object.entries(LIFTS)) {
    assert.ok(lift.min >= lift.step, `${slug}: min ${lift.min} < step ${lift.step}`);
  }
});
