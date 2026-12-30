// Coached mode: the week comes from a coach's plan instead of the built-in
// program. It exists only when the app is served from a client link
// (`/c/<token>/`, see link.js); `state.coach` is absent everywhere else, and
// every branch in the app keys on that.
//
// A plan carries its own exercise definitions, so this app needs no copy of
// the coach's exercise list:
//   { id, rev, week, note, days: [{ id, day, name, items: [item] }] }
//   item: { id, name, group, equipment, figure, unit, step, min,
//           sets, reps, w, cue, rest }
// `w: null` on an exercise that takes weight means "find your weight".

import { LIFTS, registerProgram } from '../program.js';

const STALE_MS = 6 * 60 * 60 * 1000;

export const slotKey = (planId, dayId) => `plan:${planId}:${dayId}`;

/** State for a client link that has never reached the server. */
export function enterCoach(state) {
  return {
    ...state,
    setupDone: true,
    maxes: {},
    week: { key: 'coach', slots: [] },
    coach: { name: '', from: '', plan: null, exercises: {}, outbox: [], last: null, status: 'new' },
  };
}

/** Makes the plan's days and every exercise seen so far known to the app. */
export function registerCoach(coach) {
  const lifts = {};
  for (const x of Object.values(coach.exercises || {})) {
    lifts[x.id] = {
      name: x.name,
      group: x.group,
      equipment: x.equipment,
      unit: x.unit,
      step: x.step || 0,
      min: x.min || 0,
      figure: x.figure || null,
    };
  }
  const plan = coach.plan;
  const pairings = plan
    ? plan.days.map((d) => ({
        id: slotKey(plan.id, d.id),
        groups: [d.name],
        lifts: d.items.map((it) => ({ exerciseId: it.id, sets: it.sets, reps: it.reps })),
        items: d.items,
        planId: plan.id,
        dayId: d.id,
      }))
    : [];
  registerProgram({ lifts, pairings });
}

const started = (live) =>
  live.cards.some(
    (c) => c.skipped || c.cardioDone || c.cardioStartedAt || c.cardioElapsedMs > 0 || c.rows.some((r) => r.checked)
  );

/**
 * Takes in what the server sent. Returns `state` itself when nothing
 * changed, so callers can skip a re-render. While a workout is under way the
 * new plan waits for the next sync: swapping exercises under someone mid-set
 * would lose sets.
 *
 * @param {object} state
 * @param {{ name: string, from: string, plan: object|null, done: string[] }} data
 * @param {number} now
 */
export function applyPlan(state, data, now) {
  const { coach } = state;
  const old = coach.plan;
  const plan = data.plan || null;
  const done = data.done || [];
  const same = (old && old.id) === (plan && plan.id) && (old && old.rev) === (plan && plan.rev);
  const newlyDone =
    same && plan
      ? plan.days.some((d, i) => done.includes(d.id) && !state.week.slots[i].doneSessionId)
      : false;

  if (same && !newlyDone) {
    const quiet = coach.status === 'ok' && coach.name === data.name && coach.from === data.from;
    return quiet ? state : { ...state, coach: { ...coach, name: data.name, from: data.from, status: 'ok' } };
  }

  const busy = Object.values(state.lives).some((l) => started(l) && now - l.lastTouchedAt <= STALE_MS);
  if (busy) {
    return state;
  }

  const exercises = { ...coach.exercises };
  for (const day of plan ? plan.days : []) {
    for (const it of day.items) {
      const { id, name, group, equipment, figure, unit, step, min } = it;
      exercises[id] = { id, name, group, equipment, figure, unit, step, min };
    }
  }
  const wasDone = {};
  if (old && plan && old.id === plan.id) {
    old.days.forEach((d, i) => (wasDone[d.id] = state.week.slots[i].doneSessionId));
  }
  const next = { ...coach, name: data.name, from: data.from, plan, exercises, status: 'ok' };
  registerCoach(next);
  return {
    ...state,
    coach: next,
    lives: {},
    activeSlot: null,
    week: {
      key: plan ? `plan:${plan.id}` : 'coach',
      slots: (plan ? plan.days : []).map((d) => ({
        pairingId: slotKey(plan.id, d.id),
        tier: 'rec',
        doneSessionId: wasDone[d.id] || (done.includes(d.id) ? 'coach' : null),
      })),
    },
  };
}

/** One card per plan item. `makeRow` is session.js's own row builder. */
export function planCards(items, makeRow) {
  return items.map((it) => {
    const shared = {
      coached: true,
      exerciseIds: [it.id],
      cue: it.cue || '',
      effort: null,
      skipped: false,
      skippedAt: null,
      skipReason: null,
    };
    if (it.unit === 'min') {
      return {
        ...shared,
        type: 'cardio',
        rows: [],
        machine: 'cardio',
        minutes: it.reps,
        cardioStartedAt: null,
        cardioElapsedMs: 0,
        cardioDone: false,
      };
    }
    const weighted = Boolean(it.step);
    const unit = it.unit === 'sec' ? 'seconds' : weighted ? undefined : 'reps';
    const find = weighted && it.w === null;
    const rows = Array.from({ length: it.sets }, (_, i) => ({
      ...makeRow({
        exerciseId: it.id,
        setIndex: i,
        label: String(i + 1),
        prescribedWeight: weighted ? it.w : null,
        prescribedReps: it.reps,
        unit,
      }),
      ...(find ? { weight: it.min } : {}),
    }));
    return { ...shared, type: 'lift', find, restMs: (it.rest || 90) * 1000, rows };
  });
}

/** What a finished (or abandoned) workout tells the coach. */
export function logFromLive(live, status, endedAt) {
  return {
    id: live.id,
    planId: live.planId,
    dayId: live.dayId,
    startedAt: live.startedAt,
    endedAt,
    status,
    note: '',
    items: live.cards.map((c) => {
      const item = { id: c.exerciseIds[0], sets: c.rows.filter((r) => r.checked).map((r) => ({ w: r.weight, r: r.reps })) };
      if (c.effort) item.eff = c.effort;
      if (c.skipped) item.skip = c.skipReason || 'skip';
      if (c.type === 'cardio' && c.cardioDone) {
        item.done = true;
        const minutes = Math.round(c.cardioElapsedMs / 60000);
        if (minutes > 0) item.min = minutes;
      }
      return item;
    }),
  };
}

/** Queues a workout for the coach; opening one and leaving is not a workout. */
export function queueLog(state, live, status, endedAt) {
  if (!started(live)) return state;
  const log = logFromLive(live, status, endedAt);
  return { ...state, coach: { ...state.coach, outbox: [...state.coach.outbox, log], last: log } };
}

/** Adds the client's words to the last workout and queues it again; the
 *  server replaces a workout it already has by id. */
export function addNote(state, note) {
  const { last, outbox } = state.coach;
  if (!last || !note.trim()) return state;
  const log = { ...last, note: note.trim().slice(0, 1000) };
  return { ...state, coach: { ...state.coach, last: log, outbox: [...outbox.filter((l) => l.id !== log.id), log] } };
}

/** Drops a delivered workout, unless a note was added while it was in flight. */
export function delivered(state, log) {
  return { ...state, coach: { ...state.coach, outbox: state.coach.outbox.filter((l) => l !== log) } };
}

function editCard(state, patch) {
  const live = state.lives[state.activeSlot];
  const cards = live.cards.map((c, i) => (i === live.cardIndex ? { ...c, ...patch } : c));
  return { ...state, lives: { ...state.lives, [state.activeSlot]: { ...live, cards } } };
}

/** How the exercise felt, then on to the next one. */
export function rate(state, effort) {
  const next = editCard(state, { effort });
  const live = next.lives[next.activeSlot];
  return { ...next, lives: { ...next.lives, [next.activeSlot]: { ...live, cardIndex: live.cardIndex + 1 } } };
}

/** Closes what is left as "ran out of time", so the day counts as done and
 *  the coach can see what was missed. */
export function finishAnyway(state, isDone, now) {
  const live = state.lives[state.activeSlot];
  const cards = live.cards.map((c) => (isDone(c) ? c : { ...c, skipped: true, skippedAt: now, skipReason: 'time' }));
  return { ...state, lives: { ...state.lives, [state.activeSlot]: { ...live, cards } } };
}

export const unitOf = (id) => (LIFTS[id] && LIFTS[id].unit) || '';
