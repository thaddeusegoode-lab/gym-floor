# Workout STATUS

Updated: 2026-11-29

## Current state

All 15 build tasks complete, plus a final-review fix wave (12 findings).
293 tests passing. Deploy script ready, awaiting Henry's GitHub login and
gym-floor repository creation.

## Done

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

1. Henry runs `gh auth login`
2. Create the gym-floor repository and enable GitHub Pages from the main
   branch root
3. Run `apps/workout/scripts/deploy.sh` from the Build Hub monorepo
4. Henry performs the three phone checks: offline cold start; rest timer and
   screen wake; superset resume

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
