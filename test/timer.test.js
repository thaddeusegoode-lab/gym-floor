import test from 'node:test';
import assert from 'node:assert/strict';
import { remaining, format } from '../src/timer.js';

test('remaining: when endsAt is less than now, returns 0', () => {
  const result = remaining(1000, 4000);
  assert.equal(result, 0);
});

test('remaining: calculates difference between endsAt and now', () => {
  const result = remaining(100000, 10000);
  assert.equal(result, 90000);
});

test('remaining: null endsAt returns 0', () => {
  const result = remaining(null, 10000);
  assert.equal(result, 0);
});

test('remaining: undefined endsAt returns 0', () => {
  const result = remaining(undefined, 10000);
  assert.equal(result, 0);
});

test('format: 90000 ms formats to 1:30', () => {
  const result = format(90000);
  assert.equal(result, '1:30');
});

test('format: 5000 ms formats to 0:05', () => {
  const result = format(5000);
  assert.equal(result, '0:05');
});

test('format: 0 ms formats to 0:00', () => {
  const result = format(0);
  assert.equal(result, '0:00');
});

test('format: 89500 ms rounds up to 1:30', () => {
  const result = format(89500);
  assert.equal(result, '1:30');
});

test('format: 500 ms rounds up to 0:01', () => {
  const result = format(500);
  assert.equal(result, '0:01');
});
