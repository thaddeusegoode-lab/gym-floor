# Workout STATUS

Updated: 2026-11-29

## Current state
Released. Live at https://thaddeusegoode-lab.github.io/gym-floor/ (GitHub Pages,
repo thaddeusegoode-lab/gym-floor, deployed from Build Hub main via
`scripts/deploy.sh`). 293 tests. Awaiting Henry's three phone checks.

## Done
- 2026-12-30 1.4.2: no weight is rounded up to the equipment minimum any more (a 150 lb beginner was told to skull crush the 45 lb bar off a 25 lb max); a target under the minimum shows a suggested weight and what to use instead, the lifter picks the weight, and the sets log as usual; not deployed
- 2026-12-30 1.4.1: weak-signal fixes (app opens from its saved copy instead of waiting on a hung request; a figure that fails shows its still and retries; figures re-saved after an update, on reconnect and on return); not deployed
- 2026-11-29 1.3.0: Starting weights screen (body weight, bench, squat; Beginner/Intermediate/Advanced presets; everything else derived), first-run routing, estimated label on lift cards, Fine-tune one by one kept as the long path; deployed
- 2026-11-29 1.2.1: usability audit P0/P1 fixes (sticky primary always on screen, sheet animates once, stepper in view, Partial tag on Home, cardio single primary, rows tappable, started state in the exercise strip, set-numbered button labels, Skipped in History, tall-media cap); deployed
- 2026-11-29 1.2.0: several workouts in progress at once (schema v2), exercise strip in sessions with jump-to-any, Finish workout link; deployed. Usability audit (browser-pane, 32 findings) committed; P0/P1 fixes next as 1.2.1
- 2026-11-29 1.1.0: scrollable workout strip as the Home picker; Impeccable critique/audit applied (palette retokenized to AA contrast, figure glare fixed, real pause stills, motion table, formatting, focus states, hash routing at boot); deployed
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
1. Henry: install full Xcode and run `sudo xcode-select -s /Applications/Xcode.app/Contents/Developer`, then a real-simulator pass can replace the browser-pane audit.
2. Henry's phone checks on 1.2.1 (strips on both screens, any workout any time, sticky primary).
3. Deferred from the audit: F14, F17, F20, half of F29, F31 (see usability-audit-2026-11-29.md and usability-fixes-report notes).
4. Finance app brainstorm.

## Decisions
- 2026-11-29 Design passes run through the Impeccable skill (.claude/skills/impeccable, Apache-2.0) with PRODUCT.md and DESIGN.md as its contract; its launcher binary is never run here, workers follow its documented fallback path.
- 2026-11-29 Henry's brief outranks a redundancy finding: the week strip is the picker, the list is status.

- Progression: percent of max, earned offset, one step per full success,
  drop after two consecutive 2+-miss sessions
- Every lift declares a `min` (lightest the equipment loads to). A target below
  it is never raised to it: nothing is prescribed, the card gives guidance, and
  the lifter picks a weight in 5 lb steps. Those sets earn a 5 lb step when all
  are done at the suggested weight or more, and never drop
- A max can be set below `min` (down to one step)
- Week resets: Monday 00:00 local, re-checked on every visibilitychange
- A stale session (6h untouched) closes at its last-touched time and never
  marks a slot in a week it did not belong to
- Stored sessions keep `sets` plus slim cards (type, exerciseIds, skipped,
  skippedAt); no row is stored twice
- Figures: CC0 set warmed per week (cached in service worker)
- Service worker: cache-first for the app (its own versioned, complete set) and
  for figures; network-first only on localhost. A release shows on the second
  open

## Open questions

None.
