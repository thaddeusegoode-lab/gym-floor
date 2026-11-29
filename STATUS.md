# Workout STATUS

Updated: 2026-11-29

## Current state

All 15 build tasks complete. 233 tests passing. Deploy script ready, awaiting Henry's GitHub login and gym-floor repository creation.

## Done

- 2026-11-27 Task 1–3: scaffold, fonts, smoke test; percent and progression math; session engine and timers
- 2026-11-28 Task 4–10: Home, History, Lift UI; settings; app shell, tokens, routing
- 2026-11-29 Task 11–15: PWA setup (manifest, icons, meta tags); service worker cache logic; install flow; app shortcuts; deploy prep (verify script, deploy.sh, README)

## Next up

1. Henry runs `gh auth login`
2. Create the gym-floor repository and enable GitHub Pages from the main branch root
3. Run `apps/workout/scripts/deploy.sh` from the Build Hub monorepo
4. Henry performs the three phone checks: offline cold start; rest timer and screen wake; superset resume

## Decisions

- Progression: percent of max with earned offset (previous max + sets above 10 = earned)
- Week resets: Monday morning
- Figures: CC0 set warmed per week (cached in service worker)
- Service worker: network-first for all requests except figures (cache-first with network fallback)

## Open questions

None.
