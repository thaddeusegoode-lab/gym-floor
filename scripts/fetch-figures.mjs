// Fetches exercise figure animations (webp) and descriptions for every
// LIFTS/CORE figure id used by src/program.js, from the upstream
// AbanoubAmir/open-exercise-figures repo (CC0).
//
// Usage: node scripts/fetch-figures.mjs
// Run from apps/workout/ (writes into ./assets/fig/ and ./assets/exercises.json).
//
// Resolves the upstream repo's current `main` commit via the GitHub API,
// locks it into scripts/figures.lock.json (reused on subsequent runs so the
// asset set doesn't silently drift), then downloads each figure's animation
// from jsDelivr pinned to that commit. Fails loudly (throws) on any 404
// instead of skipping a figure.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { LIFTS, CORE } from '../src/program.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const figDir = path.join(root, 'assets', 'fig');
const exercisesJsonPath = path.join(root, 'assets', 'exercises.json');
const lockPath = path.join(__dirname, 'figures.lock.json');

const REPO = 'AbanoubAmir/open-exercise-figures';
const COMMIT_API = `https://api.github.com/repos/${REPO}/commits/main`;
const EXERCISES_JSON_URL_TEMPLATE = (commit) =>
  `https://cdn.jsdelivr.net/gh/${REPO}@${commit}/exercises.json`;
const ANIMATION_URL_TEMPLATE = (commit, id) =>
  `https://cdn.jsdelivr.net/gh/${REPO}@${commit}/animations/${id}.webp`;

async function resolveCommit() {
  if (existsSync(lockPath)) {
    const lock = JSON.parse(await readFile(lockPath, 'utf8'));
    console.log(`Reusing locked commit ${lock.commit} (fetched ${lock.fetchedAt})`);
    return lock.commit;
  }

  console.log(`Resolving ${REPO}@main via GitHub API...`);
  const res = await fetch(COMMIT_API, {
    headers: { 'User-Agent': 'gym-floor-fetch-figures' },
  });
  if (!res.ok) {
    throw new Error(`Failed to resolve main commit: ${res.status} ${res.statusText}`);
  }
  const data = await res.json();
  const commit = data.sha;
  const fetchedAt = new Date().toISOString();

  await writeFile(lockPath, JSON.stringify({ commit, fetchedAt }, null, 2) + '\n');
  console.log(`Locked commit ${commit}`);
  return commit;
}

function collectFigureIds() {
  const ids = new Set();
  for (const lift of Object.values(LIFTS)) ids.add(lift.figure);
  for (const core of Object.values(CORE)) ids.add(core.figure);
  return [...ids];
}

async function downloadAnimation(commit, id) {
  const destPath = path.join(figDir, `${id}.webp`);
  if (existsSync(destPath)) {
    console.log(`  skip ${id}.webp (already present)`);
    return;
  }
  const url = ANIMATION_URL_TEMPLATE(commit, id);
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`404/fetch failure for figure "${id}": ${url} -> ${res.status} ${res.statusText}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  await writeFile(destPath, buf);
  console.log(`  downloaded ${id}.webp (${buf.length} bytes)`);
}

async function fetchExercisesJson(commit, ids) {
  console.log('Fetching upstream exercises.json...');
  const res = await fetch(EXERCISES_JSON_URL_TEMPLATE(commit));
  if (!res.ok) {
    throw new Error(`Failed to fetch exercises.json: ${res.status} ${res.statusText}`);
  }
  const all = await res.json();
  const byId = new Map(all.map((entry) => [entry.id, entry]));

  const filtered = {};
  for (const id of ids) {
    const entry = byId.get(id);
    if (!entry) {
      throw new Error(`Figure id "${id}" not found in upstream exercises.json`);
    }
    filtered[id] = {
      name: entry.name,
      description: entry.description,
      instructions: entry.instructions,
    };
  }
  await writeFile(exercisesJsonPath, JSON.stringify(filtered, null, 2) + '\n');
  console.log(`Wrote assets/exercises.json with ${Object.keys(filtered).length} entries`);
}

async function main() {
  await mkdir(figDir, { recursive: true });

  const commit = await resolveCommit();
  const ids = collectFigureIds();
  console.log(`Need ${ids.length} distinct figures.`);

  console.log('Downloading animations...');
  for (const id of ids) {
    await downloadAnimation(commit, id);
  }

  await fetchExercisesJson(commit, ids);

  console.log('Done.');
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
