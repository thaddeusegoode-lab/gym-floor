import { load, STORAGE_KEY } from '../schema.js';
import { ensureWeek } from '../week.js';
import { activeLive, reconcileLive, startSession } from '../session.js';
import { createStore } from '../store.js';
import { renderHome, bindHome } from './home.js';
import { renderSession, bindSession } from './session.js';
import { renderMaxes, bindMaxes } from './maxes.js';
import { renderSetup, bindSetup } from './setup.js';
import { renderEditWeek, bindEditWeek } from './editweek.js';
import { renderHistory, bindHistory, runExport } from './history.js';
import { serialize, exportFilename } from '../export.js';
import { h, on, offAll } from './dom.js';
import { nextArmState, disarmState } from './confirm.js';
import { renderTabs, bindTabs } from './tabs.js';
import { acquire, release } from './wakelock.js';
import { warmUrls } from '../warm.js';
import { watchFigures } from './figure-retry.js';
import { renderCoachHome, bindCoachHome } from './coach.js';
import { coachToken, linkStorage } from '../coach/link.js';
import { enterCoach } from '../coach/plan.js';
import { createSync } from '../coach/sync.js';

// ---------------------------------------------------------------------------
// Screen registry. `nav.go` of any other name falls back to `home`
// (unknown/not-yet-built screens).
// ---------------------------------------------------------------------------
const SCREENS = {
  home: { render: renderHome, bind: bindHome },
  session: { render: renderSession, bind: bindSession },
  maxes: { render: renderMaxes, bind: bindMaxes },
  setup: { render: renderSetup, bind: bindSetup },
  editweek: { render: renderEditWeek, bind: bindEditWeek },
  history: { render: renderHistory, bind: bindHistory },
};

function screenFromHash() {
  const name = location.hash.replace(/^#/, '');
  return SCREENS[name] ? name : 'home';
}

// ---------------------------------------------------------------------------
// Recovery screen. Data this build cannot render (a foreign import, a
// pairing id from a newer build) used to throw inside render and leave a
// blank screen on every boot, with no way to get the data back out.
// `migrate` repairs what it can; this is the last resort for what it
// cannot: say what broke, hand over the JSON, and offer a deliberate
// two-tap erase.
// ---------------------------------------------------------------------------
function renderRecovery(root, store, err, storage) {
  const message = (err && err.message) || String(err);

  root.innerHTML = h`<div class="recover">
    <h1 class="recover-head">Something went wrong</h1>
    <p class="recover-msg muted">${message}</p>
    <button type="button" class="btn-primary" data-recover-export>Export JSON</button>
    <button type="button" class="link-block" data-recover-reset>Reset app data</button>
    <div class="recover-text"></div>
  </div>`;
  offAll(root);

  on(root, '[data-recover-export]', 'click', () => {
    runExport(serialize(store.get()), exportFilename(new Date()), (text) => {
      const box = root.querySelector('.recover-text');
      if (box) {
        box.innerHTML = h`<textarea readonly class="hist-textarea">${text}</textarea>`;
      }
    });
  });

  let armed = false;
  on(root, '[data-recover-reset]', 'click', (evt, el) => {
    if (!armed) {
      armed = true;
      el.textContent = 'Tap again to erase everything';
      return;
    }
    storage.removeItem(STORAGE_KEY);
    location.reload();
  });
}

function createNav(store, root, storage) {
  const nav = {
    current: { screen: 'home', params: {} },
    // Renders exactly once per navigation: if the hash needs to change,
    // setting it triggers the `hashchange` handler below, which renders;
    // `go` itself does not also render in that case (that would be a
    // second render for one navigation). If the hash is already correct
    // (e.g. `go` to the screen already showing), there is no `hashchange`
    // event to rely on, so `go` renders directly.
    go(screen, params = {}) {
      const target = SCREENS[screen] ? screen : 'home';
      nav.current = { screen: target, params };
      const hash = `#${target}`;
      if (location.hash !== hash) {
        location.hash = hash;
      } else {
        renderCurrent();
      }
    },
  };

  let previousScreen = null;
  let previousCardKey = null;
  // The two-tap arm currently on screen, and a render counter -- see
  // `nextArmState`'s own doc comment in confirm.js. Replaces relying on
  // `bindTwoTap`'s "any other tap disarms" listener winning a race against
  // the very re-render its own target action triggers (Finding: arm
  // `Restart exercise`, tap `Skip exercise`, the next card renders already
  // armed, because that listener could be removed by the resulting
  // `offAll(root)` before its own turn on the same click).
  let armRecord = null;
  let renderSeq = 0;

  function renderCurrent() {
    const fromStore = store.get();

    renderSeq += 1;
    const seq = renderSeq;
    const twotap = fromStore.ui && fromStore.ui.twotap;
    const armResult = nextArmState({ twotap, record: armRecord, seq });
    armRecord = armResult.record;
    if (armResult.action === 'disarm') {
      // Some render-causing action happened while this was still armed --
      // not necessarily a tap on another control; any state change does.
      // Queued if this render is itself inside a notification round
      // already in progress (the common case here), so it lands as its
      // own separate round right after this one finishes, and that
      // round's own render sees `twotap` already null -- action 'none',
      // nothing further to disarm. One extra render, then done.
      store.set((s) => disarmState(s));
    }
    // Render *this* frame from a locally disarmed copy rather than waiting
    // for that round: otherwise the control would flash its armed label
    // for the frame `store.set` above has not yet caught up to.
    const state = armResult.action === 'disarm' ? disarmState(fromStore) : fromStore;

    const screen = SCREENS[nav.current.screen] ? nav.current.screen : 'home';
    // Only a genuine navigation (not a same-screen re-render from a state
    // change, e.g. checking a box) plays the screen-in entrance animation
    // -- otherwise it would replay on every tap.
    const isNewScreen = screen !== previousScreen;
    // The setup screen carries no tab bar on first run (nothing to switch
    // to yet -- Henry has not even set a weight) but gets one once it is
    // reopened later from Maxes, which is exactly what `setupDone` tracks.
    const showTabs =
      screen === 'session' ? false : screen === 'setup' ? state.setupDone : true;

    // Finding 17: moving to the next card inside a session is a screen
    // change with no navigation -- a bare innerHTML swap, so a tap and a
    // whole new exercise looked identical. Keyed on the card index, not on
    // the screen name, so checking a set (which re-renders the same card)
    // still animates nothing.
    const live = screen === 'session' ? activeLive(state) : null;
    const cardKey = live ? String(live.cardIndex) : null;
    const isNewCard = !isNewScreen && cardKey !== null && cardKey !== previousCardKey;
    previousCardKey = cardKey;

    try {
      const screenHtml = SCREENS[screen].render(state, nav.current.params);
      const tabsHtml = showTabs ? renderTabs(screen, Boolean(state.coach)) : '';
      const enterClass = isNewScreen ? ' enter' : isNewCard ? ' card-in' : '';
      root.innerHTML = `<div class="screen-enter${enterClass}">${screenHtml}</div>${tabsHtml}`;
      root.classList.toggle('has-tabs', showTabs);
      offAll(root);
      SCREENS[screen].bind(root, store, nav);
      if (showTabs) {
        bindTabs(root, nav);
      }
    } catch (err) {
      renderRecovery(root, store, err, storage);
      return;
    }

    // F26: the page behind an open sheet still scrolled, so a modal could
    // be dragged off its own content. Set here rather than in bindSheet,
    // which only two screens call: navigating away from a screen with a
    // sheet open has to unlock the body too.
    if (document.body) {
      document.body.style.overflow = root.querySelector('.sheet') ? 'hidden' : '';
    }

    if (screen !== previousScreen) {
      if (screen === 'session') {
        acquire();
      } else if (previousScreen === 'session') {
        release();
        clearInterval(root.__tick);
        root.__tick = null;
      }
      previousScreen = screen;
    }
  }

  window.addEventListener('hashchange', () => {
    const screen = screenFromHash();
    // Keep params if the hash still names the screen `go` already set
    // `nav.current` to (this is the render that `go` deferred to this
    // handler); otherwise (a direct hash edit/back-forward nav) there are
    // no params to keep.
    nav.current =
      screen === nav.current.screen ? nav.current : { screen, params: {} };
    renderCurrent();
  });

  store.subscribe(renderCurrent);

  return nav;
}

function boot() {
  const root = document.getElementById('app');
  const now = Date.now();

  // iOS Safari only honors `:active` styles once some touch listener
  // exists anywhere on the page; this one does nothing but unlock the
  // tap-feedback transitions in app.css.
  document.addEventListener('touchstart', () => {}, { passive: true });

  const token = coachToken(location.pathname);
  const storage = token ? linkStorage(localStorage, token) : localStorage;
  if (token) {
    // A coached client has two places to go; the rest belongs to the coach.
    SCREENS.home = { render: renderCoachHome, bind: bindCoachHome };
    delete SCREENS.maxes;
    delete SCREENS.setup;
    delete SCREENS.editweek;
  }

  let state;
  try {
    state = load(storage, new Date(now));
  } catch (err) {
    if (err.message === 'newer-version') {
      root.textContent =
        'This data was saved by a newer version of the app. Update the app to continue.';
      return;
    }
    throw err;
  }

  if (token && !state.coach) {
    state = enterCoach(state);
  }
  state = reconcileLive(ensureWeek(state, new Date(now)), now);

  // Headless/manual check only: seeds a live session on slot 3 so
  // `#session` can be screenshotted without clicking through Home first.
  // Gated to localhost so it can never fire against a real deployment.
  if (location.hostname === 'localhost' && new URLSearchParams(location.search).get('demo') === '1') {
    state = startSession(state, 3, now);
  }

  const store = createStore(state, { storage });

  fetch('./assets/exercises.json')
    .then((res) => res.json())
    .then((exercises) => {
      store.set((s) => ({ ...s, ui: { ...(s.ui || {}), exercises } }));
    })
    .catch(() => {});

  watchFigures(document);
  const nav = createNav(store, root, storage);
  // An open session always wins: Henry reopening the app mid-workout wants
  // the card he was on. Otherwise, starting weights comes first -- a fresh
  // install (or one just migrated to v3) has not set a single weight yet, so
  // there is nothing useful to resume or show until that happens. Failing
  // that, the hash is the router, at boot as much as on a hashchange:
  // reloading (or reopening the installed app) on #maxes used to land on Home
  // and rewrite the hash underneath you.
  if (activeLive(state)) {
    nav.go('session');
  } else if (!state.setupDone) {
    nav.go('setup');
  } else {
    nav.go(screenFromHash());
  }

  // ---------------------------------------------------------------------
  // Coming back to the app. ensureWeek and reconcileLive used to run only
  // at boot, and an installed app is rarely killed: left open across
  // midnight Sunday it kept showing last week's done flags, and a session
  // abandoned the day before stayed "in progress" forever. One listener
  // here covers every screen (store.set re-renders), which is also why
  // lift.js no longer keeps its own.
  // ---------------------------------------------------------------------
  let warmFigures = () => {}; // set below, where a service worker exists
  let sync = () => {};
  if (token) {
    const send = createSync({
      store,
      // A re-render would take the keyboard away from a half-written note.
      busy: () => {
        const box = document.getElementById('coach-note');
        return Boolean(box && (box === document.activeElement || box.value));
      },
    });
    let plan = null;
    let last = store.get().coach.last;
    sync = () => send();
    store.subscribe((s) => {
      if (s.coach.plan !== plan) {
        plan = s.coach.plan;
        warmFigures();
        // The workout that was open belonged to the plan this one replaced.
        if (nav.current.screen === 'session' && !activeLive(s) && !(s.ui && s.ui.justFinishedId)) {
          nav.go('home');
        }
      }
      // A workout just ended, or its note was added.
      if (s.coach.last !== last) {
        last = s.coach.last;
        sync();
      }
    });
    window.addEventListener('online', sync);
    setInterval(() => {
      if (document.visibilityState === 'visible') sync();
    }, 60000);
    sync();
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') {
      return;
    }
    store.set((s) => reconcileLive(ensureWeek(s, new Date()), Date.now()));
    warmFigures();
    sync();
  });

  // ---------------------------------------------------------------------
  // Service worker: register after the first render so it never delays
  // paint. Gated to https or localhost -- service workers refuse to
  // register on plain http anywhere else, and this keeps the guard
  // explicit rather than relying on that refusal.
  // ---------------------------------------------------------------------
  if (
    'serviceWorker' in navigator &&
    (location.protocol === 'https:' || location.hostname === 'localhost')
  ) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});

    // Warming skips what is already saved, so asking again is cheap, and one
    // ask at boot was not enough: a download the signal dropped was never
    // retried, and an update deletes the old cache, figures included, after
    // that one ask had gone to the outgoing worker.
    warmFigures = () =>
      navigator.serviceWorker.ready.then((registration) => {
        if (registration.active) {
          registration.active.postMessage({ type: 'warm', urls: warmUrls(store.get()) });
        }
      });
    navigator.serviceWorker.addEventListener('controllerchange', warmFigures);
    window.addEventListener('online', warmFigures);

    warmFigures().then(() => {
      // Headless/manual check only: writes a marker into the DOM once the
      // service worker is ready, so a `--dump-dom` run can confirm
      // registration without a real browser. Gated to localhost plus an
      // explicit query param so it never runs against a real deployment.
      if (
        location.hostname === 'localhost' &&
        new URLSearchParams(location.search).get('swcheck') === '1'
      ) {
        const marker = document.createElement('div');
        marker.id = 'swcheck';
        marker.textContent = 'sw:ready';
        document.body.appendChild(marker);
      }
    });
  }
}

// Guard all DOM access so importing this module in Node (e.g. from a test
// that imports a sibling module) never throws.
if (typeof document !== 'undefined') {
  boot();
}
