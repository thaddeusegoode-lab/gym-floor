import { load } from '../schema.js';
import { ensureWeek } from '../week.js';
import { reconcileLive } from '../session.js';
import { createStore } from '../store.js';
import { renderHome, bindHome } from './home.js';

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
    go(screen, params = {}) {
      const target = SCREENS[screen] ? screen : 'home';
      nav.current = { screen: target, params };
      renderCurrent();
      const hash = `#${target}`;
      if (location.hash !== hash) {
        location.hash = hash;
      }
    },
  };

  function renderCurrent() {
    const state = store.get();
    const screen = SCREENS[nav.current.screen] ? nav.current.screen : 'home';
    root.innerHTML = SCREENS[screen].render(state, nav.current.params);
    SCREENS[screen].bind(root, store, nav);
  }

  window.addEventListener('hashchange', () => {
    const screen = screenFromHash();
    if (screen !== nav.current.screen) {
      nav.current = { screen, params: {} };
    }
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
