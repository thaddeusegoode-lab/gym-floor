import { test } from 'node:test';
import assert from 'node:assert';
import { createWakeLock } from '../src/ui/wakelock.js';

test('acquire and release with resolved sentinel', async (t) => {
  let resolveRequest;
  const fakeNavigator = {
    wakeLock: {
      request() {
        return new Promise((resolve) => {
          resolveRequest = resolve;
        });
      },
    },
  };

  let released = 0;
  const fakeSentinel = {
    release() {
      released++;
    },
  };

  const { acquire, release } = createWakeLock(() => fakeNavigator);

  // Start acquire, but don't resolve yet
  const acquirePromise = acquire();
  assert.strictEqual(released, 0, 'nothing released yet');

  // Resolve the request with our fake sentinel
  resolveRequest(fakeSentinel);
  await acquirePromise;

  // Sentinel should be held
  assert.strictEqual(released, 0, 'sentinel held after acquire resolves');

  // Release
  release();
  assert.strictEqual(released, 1, 'sentinel released after release()');
});

test('race: acquire, release before resolve, then resolve', async (t) => {
  let resolveRequest;
  const fakeNavigator = {
    wakeLock: {
      request() {
        return new Promise((resolve) => {
          resolveRequest = resolve;
        });
      },
    },
  };

  let released = 0;
  const fakeSentinel = {
    release() {
      released++;
    },
  };

  const { acquire, release } = createWakeLock(() => fakeNavigator);

  // Start acquire
  const acquirePromise = acquire();

  // Call release before the request resolves
  release();
  assert.strictEqual(released, 0, 'nothing released yet, request still pending');

  // Now resolve the request
  resolveRequest(fakeSentinel);
  await acquirePromise;

  // The sentinel should have been released immediately upon resolution
  assert.strictEqual(released, 1, 'sentinel released when request resolves after release()');

  // A later release() should not call release again
  release();
  assert.strictEqual(released, 1, 'release() after sentinel already released is no-op');
});

test('acquire twice before resolving issues one request', async (t) => {
  let requestCount = 0;
  let resolveRequest;
  const fakeNavigator = {
    wakeLock: {
      request() {
        requestCount++;
        return new Promise((resolve) => {
          resolveRequest = resolve;
        });
      },
    },
  };

  let released = 0;
  const fakeSentinel = {
    release() {
      released++;
    },
  };

  const { acquire, release } = createWakeLock(() => fakeNavigator);

  // Call acquire twice
  const acquire1 = acquire();
  const acquire2 = acquire();

  // Should only have issued one request
  assert.strictEqual(requestCount, 1, 'only one request issued');

  // Resolve it
  resolveRequest(fakeSentinel);
  await acquire1;
  await acquire2;

  assert.strictEqual(released, 0, 'sentinel held after acquire resolves');

  release();
  assert.strictEqual(released, 1, 'sentinel released');
});

test('navigator without wakeLock resolves without throwing', async (t) => {
  const fakeNavigator = {};
  const { acquire, release } = createWakeLock(() => fakeNavigator);

  // Should not throw
  await acquire();
  release();
});
