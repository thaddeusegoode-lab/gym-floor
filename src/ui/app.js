import { load } from '../schema.js';
import { ensureWeek } from '../week.js';
import { reconcileLive } from '../session.js';
import { createStore } from '../store.js';
import { renderHome, bindHome } from './home.js';
import { offAll } from './dom.js';

// ---------------------------------------------------------------------------
// Screen registry. Only `home` exists yet; `nav.go` of any other name falls
// back to `home` (unknown/not-yet-built screens, e.g. 'session').
// ---------------------------------------------------------------------------
const SCREENS = {
  home: { render: renderHome, bind: bindHome },
};

function screenFromHash() {
  const name = location.hash.replace(/^#/, '');
  return SCREENS[name] ? name : 'home';
}

function createNav(store, root) {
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

  function renderCurrent() {
    const state = store.get();
    const screen = SCREENS[nav.current.screen] ? nav.current.screen : 'home';
    root.innerHTML = SCREENS[screen].render(state, nav.current.params);
    offAll(root);
    SCREENS[screen].bind(root, store, nav);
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

  let state;
  try {
    state = load(localStorage, new Date(now));
  } catch (err) {
    if (err.message === 'newer-version') {
      root.textContent =
        'This data was saved by a newer version of the app. Update the app to continue.';
      return;
    }
    throw err;
  }

  state = reconcileLive(ensureWeek(state, new Date(now)), now);
  const store = createStore(state, { storage: localStorage });

  fetch('./assets/exercises.json')
    .then((res) => res.json())
    .then((exercises) => {
      store.set((s) => ({ ...s, ui: { ...(s.ui || {}), exercises } }));
    })
    .catch(() => {});

  const nav = createNav(store, root);
  nav.go(state.live ? 'session' : 'home');
}

// Guard all DOM access so importing this module in Node (e.g. from a test
// that imports a sibling module) never throws.
if (typeof document !== 'undefined') {
  boot();
}
