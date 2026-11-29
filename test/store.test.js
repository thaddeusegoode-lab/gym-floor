import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultState } from '../src/schema.js';
import { createStore } from '../src/store.js';

test('createStore returns object with get, set, and subscribe methods', () => {
  const storage = {
    getItem: () => null,
    setItem: () => {},
  };
  const store = createStore(defaultState(), { storage });
  assert.equal(typeof store.get, 'function');
  assert.equal(typeof store.set, 'function');
  assert.equal(typeof store.subscribe, 'function');
});

test('get() returns current state', () => {
  const storage = {
    getItem: () => null,
    setItem: () => {},
  };
  const initial = defaultState();
  const store = createStore(initial, { storage });
  const state = store.get();
  assert.deepEqual(state, initial);
});

test('set(fn) computes next state and updates current', () => {
  const storage = {
    getItem: () => null,
    setItem: () => {},
  };
  const store = createStore(defaultState(), { storage });
  store.set((current) => ({
    ...current,
    cardioMachine: 'bike',
  }));
  assert.equal(store.get().cardioMachine, 'bike');
});

test('set(fn) persists state to storage', () => {
  const storage = {
    data: {},
    getItem: function(key) {
      return this.data[key];
    },
    setItem: function(key, value) {
      this.data[key] = value;
    },
  };
  const store = createStore(defaultState(), { storage });
  store.set((current) => ({
    ...current,
    cardioMachine: 'elliptical',
  }));
  const saved = JSON.parse(storage.getItem('gym-floor'));
  assert.equal(saved.cardioMachine, 'elliptical');
});

test('set(fn) notifies subscribers with new state', () => {
  const storage = {
    getItem: () => null,
    setItem: () => {},
  };
  const store = createStore(defaultState(), { storage });
  let called = false;
  let callCount = 0;
  let receivedState = null;
  store.subscribe((state) => {
    called = true;
    callCount++;
    receivedState = state;
  });
  store.set((current) => ({
    ...current,
    cardioMachine: 'stairs',
  }));
  assert.equal(called, true);
  assert.equal(callCount, 1);
  assert.equal(receivedState.cardioMachine, 'stairs');
});

test('subscribe returns unsubscribe function', () => {
  const storage = {
    getItem: () => null,
    setItem: () => {},
  };
  const store = createStore(defaultState(), { storage });
  const unsubscribe = store.subscribe(() => {});
  assert.equal(typeof unsubscribe, 'function');
});

test('unsubscribe stops notifications', () => {
  const storage = {
    getItem: () => null,
    setItem: () => {},
  };
  const store = createStore(defaultState(), { storage });
  let callCount = 0;
  const unsubscribe = store.subscribe(() => {
    callCount++;
  });
  store.set((current) => ({
    ...current,
    cardioMachine: 'treadmill',
  }));
  assert.equal(callCount, 1);
  unsubscribe();
  store.set((current) => ({
    ...current,
    cardioMachine: 'bike',
  }));
  assert.equal(callCount, 1);
});

test('multiple subscribers are notified', () => {
  const storage = {
    getItem: () => null,
    setItem: () => {},
  };
  const store = createStore(defaultState(), { storage });
  let count1 = 0;
  let count2 = 0;
  store.subscribe(() => {
    count1++;
  });
  store.subscribe(() => {
    count2++;
  });
  store.set((current) => ({
    ...current,
    cardioMachine: 'bike',
  }));
  assert.equal(count1, 1);
  assert.equal(count2, 1);
});

test('set notifies even if fn returns same object reference', () => {
  const storage = {
    getItem: () => null,
    setItem: () => {},
  };
  const store = createStore(defaultState(), { storage });
  let callCount = 0;
  store.subscribe(() => {
    callCount++;
  });
  const current = store.get();
  store.set(() => current);
  assert.equal(callCount, 1);
});

test('reentrant set from subscriber A is queued and delivered as a separate round, in order [A:s1, B:s1, A:s2, B:s2]', () => {
  const storage = {
    getItem: () => null,
    setItem: () => {},
  };
  const store = createStore(defaultState(), { storage });
  const deliveries = [];

  const unsubscribeA = store.subscribe((state) => {
    deliveries.push(['A', state.cardioMachine]);
    if (state.cardioMachine === 'bike') {
      store.set((current) => ({ ...current, cardioMachine: 'rower' }));
    }
  });
  store.subscribe((state) => {
    deliveries.push(['B', state.cardioMachine]);
  });

  store.set((current) => ({ ...current, cardioMachine: 'bike' }));

  assert.deepEqual(deliveries, [
    ['A', 'bike'],
    ['B', 'bike'],
    ['A', 'rower'],
    ['B', 'rower'],
  ]);
  unsubscribeA();
});

test('get() inside a later subscriber still reflects the current round state, not a state queued by an earlier subscriber', () => {
  const storage = {
    getItem: () => null,
    setItem: () => {},
  };
  const store = createStore(defaultState(), { storage });
  let bFirstNotificationSaw = null;
  let bCallCount = 0;

  store.subscribe((state) => {
    if (state.cardioMachine === 'bike') {
      store.set((current) => ({ ...current, cardioMachine: 'rower' }));
    }
  });
  store.subscribe(() => {
    bCallCount++;
    if (bCallCount === 1) {
      bFirstNotificationSaw = store.get().cardioMachine;
    }
  });

  store.set((current) => ({ ...current, cardioMachine: 'bike' }));

  assert.equal(bFirstNotificationSaw, 'bike');
});

test('unsubscribing a later subscriber mid-round does not skip it for the current round (snapshot iteration)', () => {
  const storage = {
    getItem: () => null,
    setItem: () => {},
  };
  const store = createStore(defaultState(), { storage });
  let bCallCount = 0;
  let unsubscribeB;

  store.subscribe(() => {
    unsubscribeB();
  });
  unsubscribeB = store.subscribe(() => {
    bCallCount++;
  });

  store.set((current) => ({ ...current, cardioMachine: 'bike' }));
  assert.equal(bCallCount, 1);

  store.set((current) => ({ ...current, cardioMachine: 'treadmill' }));
  assert.equal(bCallCount, 1);
});

// ---------------------------------------------------------------------------
// A throwing subscriber must not wedge the store: without try/finally,
// `notifying` stayed true forever and every later set() only queued.
// ---------------------------------------------------------------------------

test('a subscriber that throws once does not stop later sets from notifying', () => {
  const storage = {
    getItem: () => null,
    setItem: () => {},
  };
  const store = createStore(defaultState(), { storage });

  let throwNext = true;
  store.subscribe(() => {
    if (throwNext) {
      throwNext = false;
      throw new Error('render blew up');
    }
  });

  const seen = [];
  store.subscribe((state) => {
    seen.push(state.cardioMachine);
  });

  assert.throws(() => store.set((s) => ({ ...s, cardioMachine: 'bike' })), {
    message: 'render blew up',
  });

  store.set((s) => ({ ...s, cardioMachine: 'stairs' }));

  assert.deepEqual(seen, ['stairs']);
  assert.equal(store.get().cardioMachine, 'stairs');
});

test('an update queued by a subscriber still drains when a later subscriber throws', () => {
  const storage = {
    getItem: () => null,
    setItem: () => {},
  };
  const store = createStore(defaultState(), { storage });

  let queuedOnce = false;
  store.subscribe(() => {
    if (!queuedOnce) {
      queuedOnce = true;
      store.set((s) => ({ ...s, cardioMachine: 'elliptical' }));
    }
  });

  let throwNext = true;
  store.subscribe(() => {
    if (throwNext) {
      throwNext = false;
      throw new Error('render blew up');
    }
  });

  assert.throws(() => store.set((s) => ({ ...s, cardioMachine: 'bike' })), {
    message: 'render blew up',
  });

  // The reentrant update was not stranded in the queue waiting for an
  // unrelated later set() to replay it.
  assert.equal(store.get().cardioMachine, 'elliptical');
});
