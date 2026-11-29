# Gym Floor

A progressive web app for tracking gym workouts with a focus on rest timer management and exercise progression. Load a week of exercises, check sets as you complete them, and the app tracks your progress and calculates what weight you should lift next time based on your performance.

## Running tests

```bash
cd apps/workout && npm test
```

This runs the full test suite with `node --test`. All 233 tests should pass.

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

## Installing on iPhone

1. Open `https://thaddeusegoode-lab.github.io/gym-floor/` in Safari
2. Tap the **Share** button
3. Tap **Add to Home Screen**
4. Tap **Add**
5. Open the app from the home screen icon while online so the service worker caches the week's figures

## Phone checks (after each deploy)

Henry performs these three checks on his iPhone to verify the deployment:

1. **Offline cold start**: Enable airplane mode, then open the app from the icon. The Home screen should render, showing the week's exercises.

2. **Rest timer and screen wake**: Start a session, check a set to begin the rest timer. Lock the phone for two minutes. Unlock it: the timer should read `0:00` and the screen should have stayed awake during the entire rest period.

3. **Superset resume**: Mid-superset (with exercise 1A checked), swipe the app away to close it. Reopen it: the app should resume exactly where you left off, displaying exercise 1B with the figure loaded.

## Releasing

1. Bump the version in `src/version.js` (e.g., from `1.0.0` to `1.0.1`)
2. Run the full test suite: `npm test`
3. Commit the version bump: `git commit -am "bump: version"`
4. Deploy: `apps/workout/scripts/deploy.sh`
