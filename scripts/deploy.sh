#!/bin/bash
# Deploy the Gym Floor app to a separate GitHub Pages repository.
# This script uses git subtree to split out the app directory and force-push
# it to the target repo's main branch. The force push is safe because it
# targets only the separate gym-floor deployment repository, never Build Hub.

set -euo pipefail

# Navigate to the monorepo root (three levels up from this script's directory)
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
MONOREPO_ROOT="$(cd "$SCRIPT_DIR/../../.." && pwd)"
cd "$MONOREPO_ROOT"

# Step 1: Refuse if working tree is dirty
if [[ -n "$(git status --porcelain)" ]]; then
  echo "Error: working tree is dirty. Commit or stash changes and try again."
  exit 1
fi

# Step 2: Refuse if sw.js is not up to date
(cd apps/workout && node scripts/stamp-sw.mjs)
if [[ -n "$(git status --porcelain apps/workout/sw.js)" ]]; then
  echo "sw.js is stale: commit the stamped file first"
  exit 1
fi

# Step 3: Set the target remote
REMOTE="${1:-https://github.com/thaddeusegoode-lab/gym-floor.git}"

# Step 4: Create a temporary branch with just the app directory
git subtree split --prefix apps/workout -b gym-floor-deploy

# Step 5: Force-push to the target repository's main branch
git -c http.postBuffer=524288000 push --force "$REMOTE" gym-floor-deploy:main

# Step 6: Clean up the temporary branch
git branch -D gym-floor-deploy

# Step 7: Print the Pages URL
echo "Deployment complete. App available at: https://thaddeusegoode-lab.github.io/gym-floor/"
