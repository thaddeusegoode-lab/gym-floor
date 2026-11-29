import test from 'node:test';
import assert from 'node:assert/strict';
import { renderTabs } from '../src/ui/tabs.js';

// ---------------------------------------------------------------------------
// renderTabs: four tabs, fixed order, data-nav targets, active state.
// ---------------------------------------------------------------------------

function tabEntries(html) {
  return [...html.matchAll(/<button type="button" class="([^"]+)" data-nav="([a-z]+)">/g)].map(
    ([, cls, screen]) => ({ cls, screen })
  );
}

test('renderTabs: four tabs in order Week, Maxes, History, Edit targeting home/maxes/history/editweek', () => {
  const html = renderTabs('home');
  const entries = tabEntries(html);

  assert.equal(entries.length, 4);
  assert.deepEqual(entries.map((e) => e.screen), ['home', 'maxes', 'history', 'editweek']);

  const labels = [...html.matchAll(/class="tab-label">([^<]+)</g)].map((m) => m[1]);
  assert.deepEqual(labels, ['Week', 'Maxes', 'History', 'Edit']);
});

test('renderTabs: the active screen carries class "on"; the rest do not', () => {
  const html = renderTabs('maxes');
  const entries = tabEntries(html);

  for (const entry of entries) {
    if (entry.screen === 'maxes') {
      assert.equal(entry.cls, 'tab on');
    } else {
      assert.equal(entry.cls, 'tab');
    }
  }
});

test('renderTabs: an unknown active screen leaves every tab inactive', () => {
  const html = renderTabs('session');
  const entries = tabEntries(html);
  assert.ok(entries.every((e) => e.cls === 'tab'));
});

test('renderTabs: every tab has an aria-hidden icon', () => {
  const html = renderTabs('home');
  const iconCount = (html.match(/aria-hidden="true"/g) || []).length;
  assert.equal(iconCount, 4);
});
