#!/usr/bin/env node
// Generates sw.js from sw.template.js: replaces every `__VERSION__` with
// src/version.js's VERSION, and `__PRECACHE__` with a JSON array of every
// file the app needs to boot and render with no signal (index, manifest,
// css/js modules under src/, fonts, icons, exercises.json). Figures are
// deliberately excluded -- they're warmed separately after boot (see
// src/warm.js) rather than precached, since there are ~45 of them.
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

function readVersion() {
  const src = readFileSync(join(ROOT, 'src/version.js'), 'utf8');
  const match = src.match(/VERSION\s*=\s*['"]([^'"]+)['"]/);
  if (!match) {
    throw new Error('could not find VERSION in src/version.js');
  }
  return match[1];
}

// Recursively collects every `.js` and `.css` file under `dir`, returning
// `./`-relative, forward-slash paths from ROOT.
function walkSrc(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      out.push(...walkSrc(full));
    } else if (/\.(js|css)$/.test(entry)) {
      out.push(`./${relative(ROOT, full).split('\\').join('/')}`);
    }
  }
  return out;
}

function buildPrecache() {
  const fixed = [
    './',
    './index.html',
    './manifest.webmanifest',
    './assets/fonts/barlow-400.woff2',
    './assets/fonts/barlow-500.woff2',
    './assets/fonts/barlow-condensed-600.woff2',
    './assets/fonts/barlow-condensed-700.woff2',
    './assets/icons/icon-192.png',
    './assets/icons/icon-512.png',
    './assets/icons/apple-touch-icon.png',
    './assets/icons/icon.svg',
    './assets/exercises.json',
  ];
  const srcFiles = walkSrc(join(ROOT, 'src')).sort();
  return [...fixed, ...srcFiles];
}

function main() {
  const version = readVersion();
  const precache = buildPrecache();
  const template = readFileSync(join(ROOT, 'sw.template.js'), 'utf8');
  const stamped = template
    .split('__VERSION__')
    .join(version)
    .replace('__PRECACHE__', JSON.stringify(precache));
  writeFileSync(join(ROOT, 'sw.js'), stamped);
  console.log(`stamped sw.js: VERSION=${version}, ${precache.length} precached files`);
}

main();
