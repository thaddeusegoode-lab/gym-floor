# Gym Floor

A progressive web app for tracking gym workouts with a focus on rest timer management and exercise progression. Load a week of exercises, check sets as you complete them, and the app tracks your progress and calculates what weight you should lift next time based on your performance.

## Running tests

```bash
cd apps/workout && npm test
```

This runs the full test suite with `node --test`. All 293 tests should pass.
(`pretest` stamps `sw.js` first, so the service worker is never stale.)

## Running locally

Serve the app locally during development:

```bash
cd apps/workout
python3 -m http.server 8787
```

Then open `http://localhost:8787/` in your browser.

## Deployment

### One-time setup

Before the first deploy, set up GitHub authentication and create the deployment repository:

```bash
gh auth login
gh repo create thaddeusegoode-lab/gym-floor --public
```

Then enable GitHub Pages on the new repository:
- Go to the repository settings
- Navigate to Pages
- Set the source to `main` branch, root directory (`/`)

Alternatively, use the GitHub API:

```bash
gh api -X POST repos/thaddeusegoode-lab/gym-floor/pages \
  -f build_type=legacy \
  -f source[branch]=main \
  -f source[path]=/
```

### Deploying

From anywhere in the Build Hub monorepo:

```bash
apps/workout/scripts/deploy.sh
```

The script will check that your working tree is clean and that `sw.js` is up to date, then use `git subtree` to push the app to the GitHub Pages repository.

## Coached mode

Opened from a client link (`/c/<token>/`), the app takes its week from a coach
instead of `src/program.js`: exercises, sets, weights, rest and notes. Finished
workouts are saved on the phone first, then sent. Everywhere else, including
GitHub Pages, it is off and the app talks to no server.

- `src/coach/link.js`: what counts as a client link, and its own storage
- `src/coach/plan.js`: the plan's shape, cards from it, the log it produces
- `src/coach/sync.js`: sends workouts, fetches the plan, retries
- `src/ui/coach.js`: the home screen and card parts only clients see

The coach's server and page live in their own project, which copies this app.

## Installing on iPhone

1. Open `https://thaddeusegoode-lab.github.io/gym-floor/` in Safari
2. Tap the **Share** button
3. Tap **Add to Home Screen**
4. Tap **Add**
5. Open the app from the home screen icon while online so the service worker caches the week's figures

## Phone checks (after each deploy)

Henry performs these three checks on his iPhone to verify the deployment:

1. **Offline cold start**: Enable airplane mode, then open the app from the icon. The Home screen should render, showing the week's exercises.

2. **Rest timer and screen wake**: Start a session, check a set to begin the rest timer. Lock the phone for two minutes. Unlock it: the rest timer should read `0:00` (it is computed from timestamps, so backgrounding never pauses it). Separately, with the app open and untouched, the screen should stay awake while a session is running -- the wake lock holds the screen on while the app is in the foreground; it cannot keep anything awake once the phone is locked.

3. **Superset resume**: Mid-superset (with exercise 1A checked), swipe the app away to close it. Reopen it: the app should resume exactly where you left off, displaying exercise 1B with the figure loaded.

## Releasing

1. Bump `VERSION` in `src/version.js` (e.g., from `1.0.0` to `1.0.1`). Bump
   it on **any** change to a figure or other asset too, not just code: the
   service worker's cache name is built from it, so without a bump an
   updated figure keeps serving from the old cache.
2. Run the full test suite: `npm test`
3. Commit the version bump: `git commit -am "bump: version"`
4. Deploy: `apps/workout/scripts/deploy.sh`
5. On the phone, open the app twice: the first open downloads the release in
   the background, the second runs it. The app always starts from its saved
   copy, so that weak signal cannot stop it opening. (On `localhost` the
   network wins, so local edits show on reload.)

## Storage

All data lives in one `localStorage` key (`gym-floor`) on the phone. Safari
evicts storage for sites that are not installed after 7 days of disuse, so
**install the app to the home screen** (see above) rather than using it from
a Safari tab -- an installed app is exempt. `History -> Export JSON` writes
the whole state out whenever a backup is wanted.
