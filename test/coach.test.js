// Coached mode: the week, the workouts and the log when the app is opened
// from a client link. Runs in its own process, so registering a coach's
// exercises here cannot reach the other suites.
import test from 'node:test';
import assert from 'node:assert/strict';

import { defaultState, migrate, save, STORAGE_KEY } from '../src/schema.js';
import { ensureWeek } from '../src/week.js';
import {
  startSession, activeLive, checkRow, nudgeRow, skipCard, jumpTo, completeSession, cardDone, finishCardio, reconcileLive, summaryFromSession,
} from '../src/session.js';
import { enterCoach, applyPlan, addNote, delivered, rate, finishAnyway } from '../src/coach/plan.js';
import { coachToken, linkStorage } from '../src/coach/link.js';
import { createSync } from '../src/coach/sync.js';
import { createStore } from '../src/store.js';
import { warmUrls } from '../src/warm.js';
import { renderCoachHome } from '../src/ui/coach.js';
import { renderSession } from '../src/ui/session.js';
import { renderHistory } from '../src/ui/history.js';
import { renderTabs } from '../src/ui/tabs.js';

const NOW = Date.UTC(2026, 11, 28, 17);
const HOUR = 3600000;
const squat = { id: 'goblet', name: 'Goblet squat', group: 'Squat', equipment: 'dumbbell', figure: '1760', unit: '', step: 5, min: 5, sets: 3, reps: 8, w: null, cue: 'Slow down', rest: 120 };
const bench = { id: 'bench', name: 'Bench press', group: 'Chest press', equipment: 'barbell', figure: '0025', unit: '', step: 5, min: 45, sets: 2, reps: 8, w: 60, cue: '', rest: 90 };
const plank = { id: 'plank', name: 'Plank', group: 'Core', equipment: '', figure: null, unit: 'sec', step: 0, min: 0, sets: 2, reps: 30, w: null, cue: '', rest: 60 };
const walk = { id: 'easy', name: 'Easy cardio', group: 'Cardio', equipment: '', figure: null, unit: 'min', step: 0, min: 0, sets: 1, reps: 30, w: null, cue: '', rest: 0 };
const plan = (over = {}) => ({
  id: 7, rev: 1, week: 3, note: 'Good work <last> week',
  days: [
    { id: 'a', day: 'Mon', name: 'Squat and push', items: [squat, bench, plank] },
    { id: 'b', day: 'Wed', name: 'Easy cardio', items: [walk] },
  ],
  ...over,
});
const data = (p = plan(), done = []) => ({ name: 'Sam', from: 'Eli', plan: p, done });
const fresh = () => enterCoach(defaultState(new Date(NOW)));
const ready = (p, done) => applyPlan(fresh(), data(p, done), NOW);
const card = (s, i) => activeLive(s).cards[i];

test('only a client link turns coached mode on', () => {
  assert.equal(coachToken('/gym-floor/'), null);
  assert.equal(coachToken('/'), null);
  assert.equal(coachToken('/c/short/'), null);
  assert.equal(coachToken('/c/abcdefghijklmnopqrstuvwx/'), 'abcdefghijklmnopqrstuvwx');
});

test('each link keeps its own data on a shared phone', () => {
  const m = new Map();
  const raw = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  linkStorage(raw, 'a'.repeat(24)).setItem('k', '1');
  assert.equal(linkStorage(raw, 'b'.repeat(24)).getItem('k'), null);
  assert.equal(raw.getItem('k'), null);
});

test('the plan becomes the week, and a new Monday does not reset it', () => {
  const s = ready();
  assert.equal(s.week.slots.length, 2);
  const s2 = applyPlan(s, data(plan(), ['a']), NOW);
  assert.ok(s2.week.slots[0].doneSessionId);
  assert.equal(ensureWeek(s2, new Date(NOW + 14 * 24 * HOUR)), s2);
});

test('a reload keeps the coached week, slots included', () => {
  const m = new Map();
  const storage = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
  save(storage, ready());
  const back = migrate(JSON.parse(m.get(STORAGE_KEY)));
  assert.equal(back.week.slots[0].pairingId, 'plan:7:a');
  assert.equal(activeLive(startSession(back, 0, NOW)).label, 'Squat and push');
});

test('cards follow the plan: weight to find, given weight, seconds, rest', () => {
  const s = startSession(ready(), 0, NOW);
  assert.deepEqual(activeLive(s).cards.map((c) => c.type), ['lift', 'lift', 'lift']);
  assert.equal(card(s, 0).find, true);
  assert.equal(card(s, 0).rows[0].prescribedWeight, null);
  assert.equal(card(s, 0).rows[0].weight, 5);
  assert.equal(card(s, 1).rows[0].weight, 60);
  assert.equal(card(s, 2).rows[0].unit, 'seconds');
  assert.equal(card(checkRow(s, 0, 0, NOW), 0).rows[0].restEndsAt, NOW + 120000);
});

test('picking a weight carries to the sets still to come, never to done ones', () => {
  let s = startSession(ready(), 0, NOW);
  s = nudgeRow(s, 0, 0, 'weight', 3);
  assert.deepEqual(card(s, 0).rows.map((r) => r.weight), [20, 20, 20]);
  s = nudgeRow(checkRow(s, 0, 0, NOW), 0, 1, 'weight', 1);
  assert.deepEqual(card(s, 0).rows.map((r) => r.weight), [20, 25, 25]);
});

function doAll(s) {
  s = nudgeRow(s, 0, 0, 'weight', 3);
  for (let i = 0; i < 3; i++) s = checkRow(s, 0, i, NOW + i);
  s = rate(s, 'good');
  s = checkRow(s, 1, 0, NOW);
  s = skipCard(s, 1, NOW, 'hurt');
  s = jumpTo(s, 2, NOW);
  for (let i = 0; i < 2; i++) s = checkRow(s, 2, i, NOW);
  return rate(s, 'hard');
}

test('a finished workout is queued for the coach with sets, effort and pain', () => {
  const s = completeSession(doAll(startSession(ready(), 0, NOW)), NOW + HOUR);
  assert.equal(s.coach.outbox.length, 1);
  const log = s.coach.outbox[0];
  assert.deepEqual([log.planId, log.dayId, log.status], [7, 'a', 'done']);
  assert.deepEqual(log.items[0], { id: 'goblet', sets: [{ w: 20, r: 8 }, { w: 20, r: 8 }, { w: 20, r: 8 }], eff: 'good' });
  assert.deepEqual(log.items[1], { id: 'bench', sets: [{ w: 60, r: 8 }], skip: 'hurt' });
  assert.deepEqual(log.items[2], { id: 'plank', sets: [{ w: null, r: 30 }, { w: null, r: 30 }], eff: 'hard' });
  assert.ok(s.week.slots[0].doneSessionId);
  assert.deepEqual(s.adjusts, {}, 'the coach sets next week, not the app');
  assert.equal(summaryFromSession(s.sessions[0]).pairingLabel, 'Squat and push');
});

test('a note replaces the queued workout, and survives one already in flight', () => {
  let s = completeSession(doAll(startSession(ready(), 0, NOW)), NOW + HOUR);
  const inFlight = s.coach.outbox[0];
  s = delivered(addNote(s, '  knee felt fine '), inFlight);
  assert.equal(s.coach.outbox.length, 1);
  assert.equal(s.coach.outbox[0].note, 'knee felt fine');
  assert.equal(s.coach.outbox[0].id, inFlight.id);
});

test('finishing early records what was missed', () => {
  let s = startSession(ready(), 0, NOW);
  for (let i = 0; i < 3; i++) s = checkRow(s, 0, i, NOW);
  s = completeSession(finishAnyway(rate(s, 'easy'), cardDone, NOW), NOW);
  assert.deepEqual(s.coach.outbox[0].items.map((i) => i.skip), [undefined, 'time', 'time']);
  assert.ok(s.week.slots[0].doneSessionId);
});

test('opening a workout and leaving it sends nothing; an abandoned one is sent as partial', () => {
  const opened = startSession(ready(), 0, NOW);
  assert.equal(reconcileLive(opened, NOW + 7 * HOUR).coach.outbox.length, 0);
  const some = reconcileLive(checkRow(opened, 0, 0, NOW), NOW + 7 * HOUR);
  assert.equal(some.coach.outbox[0].status, 'partial');
  assert.equal(some.week.slots[0].doneSessionId, null);
});

test('cardio done without the timer still counts', () => {
  const s = completeSession(finishCardio(startSession(ready(), 1, NOW), NOW), NOW);
  assert.deepEqual(s.coach.outbox[0].items, [{ id: 'easy', sets: [], done: true }]);
});

test('an edit from the coach arrives, and keeps the days already done', () => {
  const s = completeSession(doAll(startSession(ready(), 0, NOW)), NOW);
  const days = [plan().days[1], { ...plan().days[0], items: [bench] }];
  const s2 = applyPlan(s, data(plan({ rev: 2, days })), NOW);
  assert.deepEqual(s2.week.slots.map((x) => Boolean(x.doneSessionId)), [false, true]);
  assert.equal(applyPlan(s2, data(plan({ rev: 2, days })), NOW), s2, 'same plan again changes nothing');
});

test('an edit never lands on a workout under way', () => {
  const s = checkRow(startSession(ready(), 0, NOW), 0, 0, NOW);
  assert.equal(applyPlan(s, data(plan({ rev: 2 })), NOW + HOUR), s);
  assert.equal(applyPlan(s, data(plan({ rev: 2 })), NOW + 7 * HOUR).coach.plan.rev, 2);
});

test('history can name an exercise the current plan no longer has', () => {
  const s = applyPlan(completeSession(doAll(startSession(ready(), 0, NOW)), NOW), data(plan({ id: 8, days: [plan().days[1]] })), NOW);
  assert.ok(s.coach.exercises.goblet);
  const html = renderHistory(migrate(JSON.parse(JSON.stringify(s))));
  assert.match(html, /Squat and push/);
  assert.doesNotMatch(html, /Import JSON|Clear history/);
  assert.match(html, /data-lift="goblet"/);
  assert.doesNotMatch(html, /data-lift="plank"/, 'no weight chart for an exercise without weight');
});

test('only this plan is saved ahead for offline use', () => {
  assert.deepEqual(warmUrls(ready()), ['./assets/fig/1760-still.webp', './assets/fig/0025-still.webp', './assets/fig/1760.webp', './assets/fig/0025.webp']);
});

test('screens: home, exercise, effort, unfinished, note; text is escaped', () => {
  let s = ready();
  assert.match(renderCoachHome(s), /Good work &lt;last&gt; week/);
  assert.match(renderCoachHome(s), /Start Squat and push/);
  assert.match(renderCoachHome(fresh()), /Getting your plan/);
  assert.match(renderCoachHome(applyPlan(fresh(), data(null), NOW)), /Eli is building your plan/);
  s = startSession(s, 0, NOW);
  const html = renderSession(s);
  for (const want of ['Slow down', 'Find your weight', 'This hurts', '+5 lb', '−1 rep', 'Done set 1 of 3']) assert.ok(html.includes(want), want);
  assert.doesNotMatch(html, /Adjust|Skip exercise|Restart/);
  for (let i = 0; i < 3; i++) s = checkRow(s, 0, i, NOW);
  assert.match(renderSession(s), /How did that feel/);
  assert.match(renderSession(jumpTo(s, 3, NOW)), /2 exercises left/);
  const id = activeLive(s).id;
  const done = completeSession(finishAnyway(s, cardDone, NOW), NOW);
  assert.match(renderSession({ ...done, ui: { justFinishedId: id } }), /Anything Eli should know/);
  assert.doesNotMatch(renderTabs('home', true), /Maxes|Edit/);
});

// --- sync ------------------------------------------------------------------

function phone(state, server) {
  const store = createStore(state, { storage: { setItem() {} } });
  const calls = [];
  const fetch = async (path, init = {}) => {
    calls.push(path);
    const [status, body] = server(path, init.body && JSON.parse(init.body));
    return { status, ok: status < 300, json: async () => body };
  };
  return { store, calls, fetch };
}

test('sync: sends workouts first, then takes the plan', async () => {
  const s = completeSession(doAll(startSession(ready(), 0, NOW)), NOW);
  const got = [];
  const p = phone(s, (path, body) => (body ? (got.push(body.id), [200, {}]) : [200, data(plan({ rev: 2 }), ['a'])]));
  await createSync({ store: p.store, fetch: p.fetch, now: () => NOW })();
  assert.deepEqual(p.calls, ['./api/log', './api/plan']);
  assert.equal(got.length, 1);
  assert.equal(p.store.get().coach.outbox.length, 0);
  assert.equal(p.store.get().coach.plan.rev, 2);
});

test('sync: no signal, a server error or a half-written note loses nothing', async () => {
  const s = completeSession(doAll(startSession(ready(), 0, NOW)), NOW);
  for (const [server, busy] of [[() => { throw new Error('offline'); }], [() => [500, {}]], [(p, b) => (b ? [200, {}] : [200, data()]), () => true]]) {
    const p = phone(s, server);
    await createSync({ store: p.store, fetch: p.fetch, busy, now: () => NOW })();
    assert.equal(p.store.get().coach.outbox.length, 1);
  }
});

test('sync: a link that was turned off says so and keeps the data', async () => {
  const p = phone(completeSession(doAll(startSession(ready(), 0, NOW)), NOW), () => [404, {}]);
  await createSync({ store: p.store, fetch: p.fetch, now: () => NOW })();
  assert.equal(p.store.get().coach.status, 'off');
  assert.equal(p.store.get().coach.outbox.length, 1);
  assert.match(renderCoachHome(p.store.get()), /This link is off/);
});
