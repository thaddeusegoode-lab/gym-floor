import test, { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { LIFTS } from '../src/program.js';
import { roundStep } from '../src/percent.js';
import { resolveMax, setMax, nudgeMax, estimateFor } from '../src/maxes.js';
import { defaultState } from '../src/schema.js';

describe('maxes', () => {
  describe('resolveMax', () => {
    it('resolveMax(state, barbell-bench-press) returns {max, source} from state.maxes', () => {
      const state = {
        maxes: { 'barbell-bench-press': { max: 205, source: 'you', setAt: '2024-01-01' } },
        adjusts: {},
        streaks: {},
      };
      const result = resolveMax(state, 'barbell-bench-press');
      assert.deepEqual(result, { max: 205, source: 'you' });
    });

    it('resolveMax(state, dumbbell-incline-bench-press) estimates from anchor', () => {
      const state = {
        maxes: { 'barbell-bench-press': { max: 205, source: 'you', setAt: '2024-01-01' } },
        adjusts: {},
        streaks: {},
      };
      const result = resolveMax(state, 'dumbbell-incline-bench-press');
      const ratio = LIFTS['dumbbell-incline-bench-press'].estimate.ratio;
      const expected = roundStep(ratio * 205, LIFTS['dumbbell-incline-bench-press'].step);
      assert.deepEqual(result, { max: expected, source: 'estimated' });
    });

    it('resolveMax falls back to 205 for bench if anchor missing', () => {
      const state = {
        maxes: {},
        adjusts: {},
        streaks: {},
      };
      const result = resolveMax(state, 'dumbbell-incline-bench-press');
      const ratio = LIFTS['dumbbell-incline-bench-press'].estimate.ratio;
      const expected = roundStep(ratio * 205, LIFTS['dumbbell-incline-bench-press'].step);
      assert.deepEqual(result, { max: expected, source: 'estimated' });
    });

    it('resolveMax falls back to 225 for squat anchor if missing', () => {
      const state = {
        maxes: {},
        adjusts: {},
        streaks: {},
      };
      // Find a lift with squat as base
      const squat_based_lift = Object.keys(LIFTS).find(
        slug => LIFTS[slug].estimate.base === 'barbell-back-squat'
      );
      if (!squat_based_lift) {
        this.skip();
        return;
      }
      const result = resolveMax(state, squat_based_lift);
      const ratio = LIFTS[squat_based_lift].estimate.ratio;
      const expected = roundStep(ratio * 225, LIFTS[squat_based_lift].step);
      assert.deepEqual(result, { max: expected, source: 'estimated' });
    });
  });

  describe('setMax', () => {
    it('setMax returns a new object with new max', () => {
      const state = {
        maxes: { 'barbell-bench-press': { max: 200, source: 'you', setAt: '2024-01-01' } },
        adjusts: { 'barbell-bench-press': 10 },
        streaks: { 'barbell-bench-press': 5 },
      };
      const result = setMax(state, 'barbell-bench-press', 210);
      assert.notEqual(result, state);
      assert.equal(result.maxes['barbell-bench-press'].max, 210);
      assert.equal(result.maxes['barbell-bench-press'].source, 'you');
      assert.equal(typeof result.maxes['barbell-bench-press'].setAt, 'string');
      assert.equal(result.streaks['barbell-bench-press'], 0);
      assert.ok(!('barbell-bench-press' in result.adjusts));
    });

    it('setMax leaves input state untouched', () => {
      const state = {
        maxes: { 'barbell-bench-press': { max: 200, source: 'you', setAt: '2024-01-01' } },
        adjusts: { 'barbell-bench-press': 10 },
        streaks: { 'barbell-bench-press': 5 },
      };
      const stateCopy = JSON.parse(JSON.stringify(state));
      setMax(state, 'barbell-bench-press', 210);
      assert.deepEqual(state, stateCopy);
    });

    it('setMax removes existing adjusts entry', () => {
      const state = {
        maxes: {},
        adjusts: { 'dumbbell-incline-bench-press': 5, 'cable-chest-fly': 10 },
        streaks: {},
      };
      const result = setMax(state, 'dumbbell-incline-bench-press', 80);
      assert.ok(!('dumbbell-incline-bench-press' in result.adjusts));
      assert.ok('cable-chest-fly' in result.adjusts);
    });
  });

  describe('nudgeMax', () => {
    it('nudgeMax(state, slug, -1) from 10 with step 10 stays 10 (floor)', () => {
      const state = {
        maxes: { 'cable-chest-fly': { max: 10, source: 'you', setAt: '2024-01-01' } },
        adjusts: {},
        streaks: {},
      };
      const result = nudgeMax(state, 'cable-chest-fly', -1);
      assert.equal(result.maxes['cable-chest-fly'].max, 10);
    });

    it('nudgeMax decreases by deltaSteps * step', () => {
      const state = {
        maxes: { 'barbell-bench-press': { max: 215, source: 'you', setAt: '2024-01-01' } },
        adjusts: {},
        streaks: {},
      };
      const result = nudgeMax(state, 'barbell-bench-press', -2);
      // step is 5, so 215 - 2*5 = 205
      assert.equal(result.maxes['barbell-bench-press'].max, 205);
    });

    it('nudgeMax increases by deltaSteps * step', () => {
      const state = {
        maxes: { 'barbell-bench-press': { max: 205, source: 'you', setAt: '2024-01-01' } },
        adjusts: {},
        streaks: {},
      };
      const result = nudgeMax(state, 'barbell-bench-press', 2);
      // step is 5, so 205 + 2*5 = 215
      assert.equal(result.maxes['barbell-bench-press'].max, 215);
    });

    it('nudgeMax on an estimated lift makes it source: you', () => {
      const state = {
        maxes: { 'barbell-bench-press': { max: 205, source: 'you', setAt: '2024-01-01' } },
        adjusts: {},
        streaks: {},
      };
      const result = nudgeMax(state, 'dumbbell-incline-bench-press', 1);
      const ratio = LIFTS['dumbbell-incline-bench-press'].estimate.ratio;
      const step = LIFTS['dumbbell-incline-bench-press'].step;
      const estimated = roundStep(ratio * 205, step);
      const expected = estimated + step;
      assert.equal(result.maxes['dumbbell-incline-bench-press'].max, expected);
      assert.equal(result.maxes['dumbbell-incline-bench-press'].source, 'you');
    });
  });

  describe('estimateFor', () => {
    it('estimateFor on an anchor returns the resolved value', () => {
      const resolve = slug => {
        if (slug === 'barbell-bench-press') return 205;
        return 0;
      };
      const result = estimateFor('barbell-bench-press', resolve);
      assert.equal(result, 205);
    });

    it('estimateFor on a non-anchor returns ratio * base', () => {
      const resolve = slug => {
        if (slug === 'barbell-bench-press') return 205;
        return 0;
      };
      const result = estimateFor('dumbbell-incline-bench-press', resolve);
      const ratio = LIFTS['dumbbell-incline-bench-press'].estimate.ratio;
      const step = LIFTS['dumbbell-incline-bench-press'].step;
      const expected = roundStep(ratio * 205, step);
      assert.equal(result, expected);
    });
  });
});

test('nudgeMax: floors at one step, so a max lighter than the empty bar can be set', () => {
  let state = defaultState();
  for (let i = 0; i < 60; i++) {
    state = nudgeMax(state, 'barbell-bench-press', -1);
  }
  assert.equal(resolveMax(state, 'barbell-bench-press').max, LIFTS['barbell-bench-press'].step);
});
