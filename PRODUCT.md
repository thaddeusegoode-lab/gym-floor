# Gym Floor

## What it is
A dark-only, installable phone web app one person (Henry) opens on the gym floor at LA Fitness. It runs a fixed weekly program: seven numbered workouts, four recommended and three extra, each two muscle groups, then cardio and core. Every prescribed weight is a percentage of a per-exercise max he set; a slight earned offset nudges weights up after full success. Everything is logged silently.

## Who it is for
Henry only. iPhone, Safari standalone, one thumb, sweaty hands, arm's-length reading under gym lighting, often no signal.

## Mode
Operate. Precision and restraint; patterns a gym-goer already knows. Brand lives in details, not flourish.

## Jobs
1. Open, tap Start (or Resume), do what the card says, tap the check, rest, repeat. Zero decisions mid-session.
2. See this week at a glance and jump to any workout.
3. Jump to any exercise in the workout; several workouts can be in progress.
4. Set or correct a max in seconds, from the list or from a lift card.
5. Set starting weights with three numbers or a preset.
6. Look back later: sessions, sets, a weight trend per lift.

## Constraints
- No text inputs, confirm dialogs, or dismissable toasts in a session. One primary button per session screen; secondary actions are quiet links.
- Tap targets ≥ 44px; primary 64px. Tabular numbers. Units lb; formats `155 lb × 8`, `1:30`, `Mon Nov 30`, `75%`.
- Works offline; service worker; no framework; vanilla ES modules; tests with `node --test`.
- Figures are CC0 looping WebP mannequins with the target muscle in red; UI accent must agree with that red, not fight it.
- Henry's feedback so far: no harsh colors, smooth flow, clean formatting, obvious navigation, visible tap feedback.

## Non-goals
Accounts, sync, social, nutrition, in-app program editing beyond pairings and maxes, native app store build.
