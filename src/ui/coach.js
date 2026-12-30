// The screens and card parts only a coached client sees. Same classes and
// layout as the rest of the app.

import { h, raw, on } from './dom.js';
import { activeLive, cardDone, startSession, jumpTo } from '../session.js';
import { addNote, finishAnyway, unitOf } from '../coach/plan.js';
import { LIFTS } from '../program.js';
import { plural } from './text.js';

function amount(it) {
  if (it.unit === 'min') return `${it.reps} min`;
  return `${it.sets} × ${it.reps}${it.unit === 'sec' ? ' sec' : ''}`;
}

const DAYS = { Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday' };

function emptyHtml(coach) {
  const who = coach.from || 'Your coach';
  const text = {
    new: ['Getting your plan', 'If this takes more than a few seconds, check your signal. It keeps trying.'],
    ok: [`Hi ${coach.name}`, `${who} is building your plan. It will show up here when it is ready.`],
    off: ['This link is off', `Ask ${coach.from || 'your coach'} to send you a new one.`],
  }[coach.status];
  return h`<h1 class="home-head coach-head">${text[0]}</h1><p class="muted">${text[1]}</p>`;
}

export function renderCoachHome(state) {
  const { coach, week } = state;
  const { plan } = coach;
  if (!plan || coach.status === 'off') {
    return h`<div class="screen-home">${raw(emptyHtml(coach))}</div>`;
  }

  const live = new Set(Object.keys(state.lives).map(Number));
  const done = week.slots.filter((s) => s.doneSessionId).length;
  const left = plan.days.findIndex((d, i) => live.has(i) && !week.slots[i].doneSessionId);
  const primary = left !== -1 ? left : week.slots.findIndex((s) => !s.doneSessionId);

  const rows = plan.days
    .map((d, i) => {
      const isDone = Boolean(week.slots[i].doneSessionId);
      const what =
        d.items.length === 1 ? amount(d.items[0]) : `${d.items.length} exercises`;
      const text = h`<span class="coach-day"><b>${d.name}</b><span class="muted">${DAYS[d.day] || d.day} · ${what}</span></span>`;
      if (isDone) {
        return h`<div class="row done">${raw(text)}<span class="check" aria-label="Done">&#10003;</span></div>`;
      }
      if (i === primary) {
        const list = d.items.length === 1 ? '' : h`<span class="coach-list muted">${d.items.map((x) => x.name).join(', ')}</span>`;
        return h`<div class="row next"><span class="row-top">${raw(text)}</span>${raw(list)}
          <button type="button" class="btn-primary start-btn" data-slot="${i}">${live.has(i) ? 'Resume' : 'Start'} ${d.name}</button></div>`;
      }
      return h`<button type="button" class="row" data-slot="${i}">${raw(text)}<span class="row-status">${live.has(i) ? raw('<span class="wk-resume">Resume</span>') : ''}<span class="chevron" aria-hidden="true">&rsaquo;</span></span></button>`;
    })
    .join('');

  const note = plan.note ? h`<div class="coach-note"><b>From ${coach.from}</b>${plan.note}</div>` : '';
  const waiting = coach.outbox.length
    ? h`<p class="muted coach-foot">${coach.outbox.length} ${plural(coach.outbox.length, 'workout')} saved on this phone. Sends when you have signal.</p>`
    : '';
  const allDone = done === plan.days.length;
  return h`<div class="screen-home">
    <h1 class="home-head coach-head">Week ${plan.week}</h1>
    <p class="muted coach-count">${allDone ? `Every workout done. ${coach.from} will send your next week.` : `${done} of ${plan.days.length} workouts done`}</p>
    <div class="coach-bar" aria-hidden="true">${raw(plan.days.map((d, i) => `<i${week.slots[i].doneSessionId ? ' class="on"' : ''}></i>`).join(''))}</div>
    ${raw(note)}
    <div class="week-list">${raw(rows)}</div>
    ${raw(waiting)}
    ${raw(installHtml())}
  </div>`;
}

// An iPhone gives no install prompt, and the app only behaves like one from
// the home screen, so say it once, quietly, where it applies.
function installHtml() {
  const nav = globalThis.navigator;
  if (!nav || !/iPhone|iPad/.test(nav.userAgent || '') || nav.standalone) return '';
  return '<p class="muted coach-foot">Keep this handy: tap Share, then Add to Home Screen.</p>';
}

export function bindCoachHome(root, store, nav) {
  on(root, '[data-slot]', 'click', (evt, el) => {
    store.set((s) => startSession(s, Number(el.dataset.slot), Date.now()));
    nav.go('session');
  });
}

// --- Exercise card parts ---------------------------------------------------

export function coachTag(id) {
  const x = LIFTS[id];
  const unit = { 'each side': 'Each side', 'per hand': 'Weight in each hand' }[unitOf(id)];
  return [x.group, x.equipment, unit].filter(Boolean).join(' · ');
}

export function coachLines(state, card) {
  const cue = card.cue ? h`<div class="coach-note"><b>From ${state.coach.from}</b>${card.cue}</div>` : '';
  const find =
    card.find && !card.rows.some((r) => r.checked)
      ? h`<div class="coach-note"><b>Find your weight</b>Start light. Pick a weight you could lift 3 more times at the end of the set.</div>`
      : '';
  return cue + find;
}

/** The same buttons as Gym Floor's, but each one says what it changes. */
export function coachStepper(row, i, step) {
  const button = (field, delta, text) =>
    h`<button type="button" class="step" data-step="${i}" data-field="${field}" data-delta="${delta}">${delta < 0 ? '−' : '+'}${text}</button>`;
  const weight = row.weight === null ? '' : button('weight', -1, `${step} lb`) + button('weight', 1, `${step} lb`);
  const by = row.unit === 'seconds' ? 5 : 1;
  const unit = by === 5 ? '5 sec' : '1 rep';
  return h`<div class="stepper">${raw(weight + button('reps', -by, unit) + button('reps', by, unit))}</div>`;
}

export function effortHtml() {
  return h`<div class="coach-ask">How did that feel?</div><div class="coach-effort">
    <button type="button" data-effort="easy">Easy<span>plenty left</span></button>
    <button type="button" data-effort="good">Good<span>a few reps left</span></button>
    <button type="button" data-effort="hard">Hard<span>nothing left</span></button></div>`;
}

export function cantHtml() {
  return h`<div class="quiet-links">
    <button type="button" class="link-block" data-cant="hurt">This hurts</button>
    <span class="dot" aria-hidden="true">&middot;</span>
    <button type="button" class="link-block" data-cant="gear">I don't have this</button></div>`;
}

// --- End of a workout ------------------------------------------------------

export function unfinished(live) {
  return live.cards.filter((c) => !cardDone(c)).length;
}

export function renderLeft(live) {
  const n = unfinished(live);
  return h`<div class="done-card"><h1 class="done-head">${n} ${plural(n, 'exercise')} left</h1>
    <button type="button" class="btn-primary" data-goback>Go back to ${n === 1 ? 'it' : 'them'}</button>
    <button type="button" class="two-tap" data-anyway>Finish without ${n === 1 ? 'it' : 'them'}</button></div>`;
}

export function bindLeft(root, store) {
  on(root, '[data-goback]', 'click', () =>
    store.set((s) => jumpTo(s, activeLive(s).cards.findIndex((c) => !cardDone(c)), Date.now()))
  );
  on(root, '[data-anyway]', 'click', () => store.set((s) => finishAnyway(s, cardDone, Date.now())));
}

export function noteHtml(from) {
  return h`<label class="coach-ask" for="coach-note">Anything ${from} should know?</label>
    <textarea id="coach-note" class="coach-text" maxlength="1000" placeholder="Sore spots, sleep, what felt good"></textarea>
    <button type="button" class="btn-primary" data-home>Send to ${from}</button>`;
}

export const withNote = (state, root) => {
  const box = root.querySelector('#coach-note');
  return box ? addNote(state, box.value) : state;
};
