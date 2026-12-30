// Bottom tab bar -- shown on every screen except `session` (the gym-floor
// screen stays single-purpose: one primary action, no bar competing with
// it). Four destinations, always in this order.

import { h, raw, on } from './dom.js';

const ICON_GRID =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="6" r="2" fill="currentColor"/><circle cx="12" cy="6" r="2" fill="currentColor"/><circle cx="18" cy="6" r="2" fill="currentColor"/><circle cx="6" cy="12" r="2" fill="currentColor"/><circle cx="12" cy="12" r="2" fill="currentColor"/><circle cx="18" cy="12" r="2" fill="currentColor"/><circle cx="12" cy="18" r="2" fill="currentColor"/></svg>';

const ICON_BARBELL =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><line x1="2" y1="12" x2="22" y2="12"/><rect x="1.5" y="8" width="3" height="8" rx="1"/><rect x="19.5" y="8" width="3" height="8" rx="1"/><rect x="6" y="9.5" width="2" height="5"/><rect x="16" y="9.5" width="2" height="5"/></svg>';

const ICON_CLOCK =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/></svg>';

const ICON_PENCIL =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l1-4L15 6l3 3L8 19z"/><path d="M13 8l3 3"/></svg>';

const TABS = [
  { screen: 'home', label: 'Week', icon: ICON_GRID },
  { screen: 'maxes', label: 'Maxes', icon: ICON_BARBELL },
  { screen: 'history', label: 'History', icon: ICON_CLOCK },
  { screen: 'editweek', label: 'Edit', icon: ICON_PENCIL },
];

function tabHtml(tab, activeScreen) {
  const cls = tab.screen === activeScreen ? 'tab on' : 'tab';
  return h`<button type="button" class="${raw(cls)}" data-nav="${tab.screen}"><span class="tab-icon">${raw(
    tab.icon
  )}</span><span class="tab-label">${tab.label}</span></button>`;
}

/**
 * Renders the bottom tab bar: Week / Maxes / History / Edit, in that
 * order, the one matching `activeScreen` carrying class `on`.
 *
 * @param {string} activeScreen
 * @returns {string}
 */
export function renderTabs(activeScreen, coached = false) {
  // The coach sets the maxes and the week, so a client has no use for those.
  const tabs = coached ? TABS.filter((t) => t.screen === 'home' || t.screen === 'history') : TABS;
  const itemsHtml = tabs.map((tab) => tabHtml(tab, activeScreen)).join('');
  return h`<nav class="tabs">${raw(itemsHtml)}</nav>`;
}

/**
 * Wires the tab bar: tapping a tab navigates to its screen. Scoped to
 * `.tab[data-nav]` so it never doubles up with a screen's own
 * `[data-nav]` bindings (if any) on the same root.
 *
 * @param {Element} root
 * @param {object} nav
 */
export function bindTabs(root, nav) {
  on(root, '.tab[data-nav]', 'click', (evt, el) => {
    nav.go(el.dataset.nav);
  });
}
