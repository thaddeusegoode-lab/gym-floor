import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PCT, roundStep, workingWeight, epley } from '../src/percent.js';

describe('percent', () => {
  it('roundStep(153.75, 5) === 155', () => {
    assert.equal(roundStep(153.75, 5), 155);
  });

  it('roundStep(152.4, 5) === 150', () => {
    assert.equal(roundStep(152.4, 5), 150);
  });

  it('roundStep(97, 10) === 100', () => {
    assert.equal(roundStep(97, 10), 100);
  });

  it('workingWeight({max:205, reps:8, step:5}) === 155', () => {
    assert.equal(workingWeight({ max: 205, reps: 8, step: 5 }), 155);
  });

  it('workingWeight({max:205, reps:8, step:5, adjust:5}) === 160', () => {
    assert.equal(workingWeight({ max: 205, reps: 8, step: 5, adjust: 5 }), 160);
  });

  it('workingWeight({max:80, reps:10, step:5}) === 55', () => {
    assert.equal(workingWeight({ max: 80, reps: 10, step: 5 }), 55);
  });

  it('workingWeight({max:45, reps:12, step:10, min:10}) === 30', () => {
    assert.equal(workingWeight({ max: 45, reps: 12, step: 10, min: 10 }), 30);
  });

  it('workingWeight({max:20, reps:15, step:10, min:10, adjust:-20}) === null (never raised to min)', () => {
    assert.equal(workingWeight({ max: 20, reps: 15, step: 10, min: 10, adjust: -20 }), null);
  });

  it('workingWeight: a whole earned step moves a tie by exactly one step', () => {
    const base = { max: 175, reps: 10, step: 5 }; // 122.49999999999999
    assert.equal(workingWeight({ ...base, adjust: 10 }), workingWeight(base) + 10);
  });

  it('epley(185, 5, 5) === 215', () => {
    assert.equal(epley(185, 5, 5), 215);
  });

  it('epley(205, 1, 5) === 205', () => {
    assert.equal(epley(205, 1, 5), 205);
  });

  it('workingWeight({max:205, reps:9, step:5}) throws (unknown rep target)', () => {
    assert.throws(() => {
      workingWeight({ max: 205, reps: 9, step: 5 });
    });
  });
});
