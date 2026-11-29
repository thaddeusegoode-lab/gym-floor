import test from 'node:test';
import assert from 'node:assert/strict';
import { remaining, format, formatDuration } from '../src/timer.js';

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

// ---------------------------------------------------------------------------
// formatDuration: a session length is not a stopwatch reading (finding 21),
// and it carries its unit so `1:30` on the rest bar and a session length are
// never the same glyph shape at two scales (finding 22).
// ---------------------------------------------------------------------------

test('formatDuration: under an hour reads as whole minutes with a unit', () => {
  assert.equal(formatDuration(32 * 60000), '32 min');
  assert.equal(formatDuration(18 * 60000), '18 min');
  assert.equal(formatDuration(47 * 60000 + 29000), '47 min');
});

test('formatDuration: rolls over the hour instead of running past 60', () => {
  // The case that shipped as "68:12".
  assert.equal(formatDuration(68 * 60000 + 12000), '1 h 8 min');
  assert.equal(formatDuration(60 * 60000), '1 h');
  assert.equal(formatDuration(120 * 60000), '2 h');
  assert.equal(formatDuration(125 * 60000), '2 h 5 min');
});

test('formatDuration: zero and negatives are 0 min, never NaN or -1 min', () => {
  assert.equal(formatDuration(0), '0 min');
  assert.equal(formatDuration(-5000), '0 min');
});
