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
