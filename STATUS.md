# Workout STATUS

Updated: 2026-11-29

## Current state
Released. Live at https://thaddeusegoode-lab.github.io/gym-floor/ (GitHub Pages,
repo thaddeusegoode-lab/gym-floor, deployed from Build Hub main via
`scripts/deploy.sh`). 293 tests. Awaiting Henry's three phone checks.

## Done
- 2026-11-29 1.0.1: bottom tabs, ‹ Week back control in sessions, tap feedback and motion; deployed
- 2026-11-29 Deployed to GitHub Pages; manifest, sw.js, figures, fonts all serve 200 (plan Task 16)

- 2026-11-27 Task 1-3: scaffold, fonts, smoke test; percent and progression
  math; session engine and timers
- 2026-11-28 Task 4-10: Maxes, Home, Edit week, History, lift/superset/core
  cards, cardio card, Done screen; app shell, tokens, routing
- 2026-11-29 Task 11-15: PWA setup (manifest, icons, meta tags); service
  worker precache and figure warming; install flow; deploy prep (verify
  script, deploy.sh, README)
- 2026-11-29 Final-review fix wave: in-place rest/cardio tick patching;
  foreign-data tolerance plus a recovery screen; store try/finally; week
  rollover on reconcile and on visibilitychange; mid-session max recompute;
  iOS share-sheet export; slim stored sessions (~5 KB, was ~10 KB);
  per-lift minimum loadable weight; Skip keeps logged sets; spec-correct
  drop rule

## Next up
1. Henry: install on iPhone (Safari → Share → Add to Home Screen), open once online.
2. Phone check 1: airplane mode, cold open from the icon, Home renders.
3. Phone check 2: start a session, check a set, lock the phone two minutes, unlock: rest reads 0:00.
4. Phone check 3: mid-superset with 1A checked, swipe the app away, reopen: resumes on 1B with figure B.
5. Record results here; fix anything that fails before starting the finance app.

## Decisions

- Progression: percent of max, earned offset, one step per full success,
  drop after two consecutive 2+-miss sessions
- Every lift declares a `min` (lightest the equipment loads to); no
  prescribed weight or nudge can land below it
- Week resets: Monday 00:00 local, re-checked on every visibilitychange
- A stale session (6h untouched) closes at its last-touched time and never
  marks a slot in a week it did not belong to
- Stored sessions keep `sets` plus slim cards (type, exerciseIds, skipped,
  skippedAt); no row is stored twice
- Figures: CC0 set warmed per week (cached in service worker)
- Service worker: network-first for all requests except figures (cache-first
  with network fallback)

## Open questions

None.
